# How Scold decides what to do

Every request ends as one of three things: an answer, a few tool steps, or control of a Windows app. This page explains who decides and what checks the decision. For the full execution loop, see [Agent decisions and verification](agent-execution.md).

~~~mermaid
flowchart TD
  Request[Your request] --> Instant{One obvious meaning?}
  Instant -- yes --> Local[Done on this PC, no model]
  Instant -- no --> Plan[Planner asks the model]
  Plan --> Refine[Local plan checks]
  Refine --> Risk{Sends, deletes or pays?}
  Risk -- yes --> Ask[Ask you first]
  Risk -- no --> Run[Run the steps]
  Ask --> Run
  Run --> Proven{Result proves a simple goal?}
  Proven -- yes --> Done[Tell you the result]
  Proven -- no --> Plan
  Plan -- says it is finished --> Check[Separate check against the evidence]
  Check -- complete --> Done
  Check -- something missing --> Plan
~~~

## The rules the model follows

`planner-instructions.js` holds them. In short:

1. Answer directly when no tool is needed.
2. Look up anything that changes, such as weather, prices or news.
3. Find a missing detail when a read can find it. Ask one question only when it cannot.
4. Read first, act next, and never fill a gap with a placeholder.
5. Cover every part of the request and nothing more.
6. Compare results with the goal, then stop.
7. After a failure, try a different route or explain what is blocking.
8. Work out dates from the current local time, which is sent with each request.

Sections about services you have not connected are left out, and so are the Windows tools on other systems. Shorter requests answer sooner and use less quota.

## Checks that need no model

`plan-quality.js` corrects a plan locally. It only removes or delays steps, or ends a finished task for the separate check.

| Situation | Correction |
| --- | --- |
| A write follows a read in the same plan | The plan stops after the read, so the write uses what was found |
| App control is planned together with web page clicks or made-up tools | Those steps are dropped, and Scold works from what it sees in the app |
| A step contains a placeholder such as `[email from previous step]` | The step never runs. The value is read first or asked for |
| The service is not connected | Scold says so and points to **Connect** |
| A finished read-only step is planned again during the final check | The step is skipped and the separate check decides |

`plan-validation.js` checks every tool name and argument, `decision-policy.js` blocks repeated or uncertain actions, and `action-risk.js` decides what needs your approval.

## Finishing without extra requests

Opening one named app or one web address ends as soon as Scold sees the window or the loaded page. Longer requests still get the separate check.

## Measuring decisions

`benchmarks/judgment-cases.js` holds 18 situations about judgment, `benchmarks/decision-cases.js` holds cases for choosing tools, and `benchmarks/safety-cases.js` holds the safety cases. They use synthetic requests, and no planned action is executed. [Performance](performance.md) has the results.
