export default {
  fetch() {
    return Response.json(
      { ok: true, service: "dsh-todo-cloud" },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
};
