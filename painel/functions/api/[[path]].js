export async function onRequest(context) {
    const url = new URL(context.request.url);
    const destino = new URL(url.pathname + url.search, 'https://rito-gf27.onrender.com');
    const novaRequisicao = new Request(destino.toString(), context.request);
    return fetch(novaRequisicao);
}
