import { expect } from "chai";
import { compareCoverage } from "../../.github/scripts/coverageGate.mjs";

const summary = (lines, branches)=>{
  return { total: { lines: { pct: lines }, branches: { pct: branches } } };
};

describe("coverage gate of the CI", ()=>{
  it("should accept the same coverage", ()=>{
    expect(compareCoverage(summary(88.43, 90.29), summary(88.43, 90.29))).to.deep.include({ decreased: [] });
  });
  it("should accept an increase", ()=>{
    expect(compareCoverage(summary(88.43, 90.29), summary(88.51, 90.46)).decreased).to.deep.equal([]);
  });
  it("should report a decrease of the line coverage", ()=>{
    expect(compareCoverage(summary(88.43, 90.29), summary(88.42, 90.29)).decreased).to.deep.equal(["lines"]);
  });
  it("should report a decrease of the branch coverage even if the line coverage increased", ()=>{
    expect(compareCoverage(summary(88.43, 90.29), summary(89, 90)).decreased).to.deep.equal(["branches"]);
  });
  it("should throw if a summary has no number, instead of accepting it", ()=>{
    expect(()=>{
      compareCoverage(summary(88.43, 90.29), summary("Unknown", 90.29));
    }).to.throw("lines");
    expect(()=>{
      compareCoverage({}, summary(88.43, 90.29));
    }).to.throw("lines");
  });
});
