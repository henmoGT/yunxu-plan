import { statusAPI } from "./api/status.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/status") {
      return statusAPI();
    }

    return Response.json({
      message: "Yunxu API",
      path: url.pathname,
    });
  },
};