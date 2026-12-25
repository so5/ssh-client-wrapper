import { expect } from "chai";
import { compareCoverage, fromCoveralls, fetchCoveralls, findBaseline } from "../../.github/scripts/coverageGate.mjs";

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
  it("should compute the percentages of a build of Coveralls as c8 does", ()=>{
    const build = { covered_lines: 2393, relevant_lines: 2706, covered_branches: 549, relevant_branches: 608 };
    //549/608 is 90.296...%, c8 does not round it up
    expect(fromCoveralls(build)).to.deep.equal(summary(88.43, 90.29));
  });
  it("should use the newest commit which has a result", async ()=>{
    const results = { b: "of b", c: "of c" };
    const found = await findBaseline(["a", "b", "c"], async (sha)=>{ return results[sha] ?? null; });
    expect(found).to.deep.equal({ sha: "b", summary: "of b" });
  });
  it("should return null if no commit has a result", async ()=>{
    expect(await findBaseline(["a", "b"], async ()=>{ return null; })).to.be.null;
  });
  it("should take a 404 of Coveralls as no result", async ()=>{
    expect(await fetchCoveralls("a", async ()=>{ return { ok: false, status: 404 }; })).to.be.null;
  });
  it("should throw on another error of Coveralls instead of using an older result", async ()=>{
    let error;
    await fetchCoveralls("a", async ()=>{ return { ok: false, status: 503 }; }).catch((e)=>{
      error = e;
    });
    expect(error?.message).to.contain("503");
  });
});
