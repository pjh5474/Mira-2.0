// What a Studio route group receives from handleStudio once the case is resolved and readable. Groups run in the original route order and
// return undefined to let the request continue to the next group.
import type { CaseState, Limits } from "../case";
import type { ledger } from "../http";
import type { ProductCaseContext } from "../run-start";

export type StudioRoute = {
  req: Request; env: Env; url: URL; internal?: ProductCaseContext;
  parts: string[]; caseId: string; sub: string; subId: string; sub2: string; sub3: string; m: string;
  L: ReturnType<typeof ledger>; c: CaseState; limits: Limits;
};
