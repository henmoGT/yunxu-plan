export function statusAPI() {
  return Response.json({
    name: "云序计划",
    status: "running",
    version: "0.1.0",
  });
}