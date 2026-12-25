import type { Instrumentation } from "next";

/** Every error the server did not expect ends up here. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { recordProblem } = await import("@/server/problems");
  await recordProblem(`${request.method} ${context.routePath}`, error);
};
