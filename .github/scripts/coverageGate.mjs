//fail if the coverage of a pull request is lower than that of its base
//usage: node coverageGate.mjs <coverage-summary.json of the base> <coverage-summary.json of the pull request>
//set ALLOW_DECREASE=true to report a decrease without failing
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const metrics = ["lines", "branches"];

export const compareCoverage = (base, head)=>{
  const rows = metrics.map((name)=>{
    const [before, after] = [base, head].map((summary)=>{
      const pct = summary.total?.[name]?.pct;
      if (typeof pct !== "number") {
        throw new TypeError(`no number for the coverage of ${name}: ${pct}`);
      }
      return pct;
    });
    return { name, before, after };
  });
  return { rows, decreased: rows.filter((e)=>{ return e.after < e.before; }).map((e)=>{ return e.name; }) };
};

const main = (baseFile, headFile)=>{
  const [base, head] = [baseFile, headFile].map((file)=>{ return JSON.parse(fs.readFileSync(file, "utf8")); });
  const { rows, decreased } = compareCoverage(base, head);
  const report = [
    `### coverage (${process.platform})`,
    "| | base | pull request |",
    "|---|---|---|",
    ...rows.map((e)=>{ return `| ${e.name} | ${e.before}% | ${e.after}% |`; })
  ].join("\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  }
  if (decreased.length === 0) {
    return;
  }
  const message = `the coverage of ${decreased.join(" and ")} decreased`;
  if (process.env.ALLOW_DECREASE === "true") {
    console.log(`::warning::${message} (allowed by the label of the pull request)`);
    return;
  }
  console.log(`::error::${message}`);
  process.exitCode = 1;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(...process.argv.slice(2));
}
