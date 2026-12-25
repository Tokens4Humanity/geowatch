// Fixed destination even for paths starting with // or containing a URL.
// Leave the fragment unset so browsers retain existing email activation links.
export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== "geowatch.tokens4humanity.com")
      return new Response(null, { status: 404 });
    url.protocol = "https:";
    url.host = "geo.tokens4humanity.com";
    url.port = "";
    return Response.redirect(url.href, 308);
  },
};
