export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.pathname.startsWith("/backend/") || url.pathname === "/backend") {
    return new Response("Tidak ditemukan", { status: 404 });
  }
  return context.next();
}
