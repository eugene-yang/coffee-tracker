# Caddy with the Cloudflare DNS plugin: certificates from Let's Encrypt through a DNS challenge, so the
# app gets HTTPS on a LAN address without opening any port to the internet
FROM caddy:2-builder AS build
RUN xcaddy build --with github.com/caddy-dns/cloudflare

FROM caddy:2
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY deploy/Caddyfile /etc/caddy/Caddyfile
