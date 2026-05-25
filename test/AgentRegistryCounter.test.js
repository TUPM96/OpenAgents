const { expect } = require("chai");
const { ethers, network } = require("hardhat");

function parseAgentRegistered(registry, receipt) {
  for (const log of receipt.logs) {
    try {
      const parsed = registry.interface.parseLog(log);
      if (parsed && parsed.name === "AgentRegistered") {
        return parsed;
      }
    } catch (_) {
      // Ignore logs from other contracts.
    }
  }

  throw new Error("AgentRegistered event not found");
}

describe("AgentRegistry counter IDs", function () {
  let registry;
  let fee;
  let agentOwnerA;
  let agentOwnerB;

  beforeEach(async function () {
    [, agentOwnerA, agentOwnerB] = await ethers.getSigners();
    fee = ethers.parseEther("0.01");

    const AgentRegistry = await ethers.getContractFactory("AgentRegistry");
    registry = await AgentRegistry.deploy(fee);
    await registry.waitForDeployment();
  });

  afterEach(async function () {
    await network.provider.send("evm_setAutomine", [true]);
  });

  it("assigns unique IDs to same-name agents mined in the same block", async function () {
    await network.provider.send("evm_setAutomine", [false]);

    const pendingA = await registry
      .connect(agentOwnerA)
      .registerAgent("shared-agent", "https://agent-a.example", { value: fee });
    const pendingB = await registry
      .connect(agentOwnerB)
      .registerAgent("shared-agent", "https://agent-b.example", { value: fee });

    await network.provider.send("evm_mine");

    const receiptA = await pendingA.wait();
    const receiptB = await pendingB.wait();

    const eventA = parseAgentRegistered(registry, receiptA);
    const eventB = parseAgentRegistered(registry, receiptB);
    const agentIdA = eventA.args.agentId;
    const agentIdB = eventB.args.agentId;

    expect(receiptA.blockNumber).to.equal(receiptB.blockNumber);
    expect(agentIdA).to.equal(ethers.toBeHex(1, 32));
    expect(agentIdB).to.equal(ethers.toBeHex(2, 32));
    expect(agentIdA).to.not.equal(agentIdB);

    const agentA = await registry.getAgent(agentIdA);
    const agentB = await registry.getAgent(agentIdB);

    expect(agentA.owner).to.equal(agentOwnerA.address);
    expect(agentA.name).to.equal("shared-agent");
    expect(agentA.endpoint).to.equal("https://agent-a.example");
    expect(agentA.active).to.equal(true);

    expect(agentB.owner).to.equal(agentOwnerB.address);
    expect(agentB.name).to.equal("shared-agent");
    expect(agentB.endpoint).to.equal("https://agent-b.example");
    expect(agentB.active).to.equal(true);

    expect(await registry.ownerAgents(agentOwnerA.address, 0)).to.equal(agentIdA);
    expect(await registry.ownerAgents(agentOwnerB.address, 0)).to.equal(agentIdB);
    expect(await registry.getActiveAgentCount()).to.equal(2);
    expect(await registry.nextAgentId()).to.equal(3);
  });
});
