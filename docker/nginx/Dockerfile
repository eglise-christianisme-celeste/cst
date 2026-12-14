# Gateway applicatif CST / CSMO.
# Il ne contient ni le frontend ni le backend : il route uniquement les flux.
# nginx 1.30 (branche stable), épinglé par digest : la rafraîchir délibérément, puis rescanner.
FROM nginx:1.30-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce

# Modules dynamiques livrés avec l'image mais jamais chargés ici (aucun load_module) : retirés hors réseau avec
# leurs dépendances (gd, libx11, fontconfig, libexpat, libxslt, geoip...). curl aussi, avec libcurl et brotli-libs
# (failles HIGH d'octobre 2026) : rien ne s'en sert, la sonde de santé utilise wget de busybox.
# Sans root : le processus maître tourne comme les workers (utilisateur nginx, port 8080), pid et fichiers
# temporaires dans /tmp. Les droits de lecture sur media et static ne changent pas (les workers étaient déjà nginx).
# busybox (CVE-2026-140044, HIGH, décembre 2026) : corrigé en 1.37.0-r32 dans Alpine 3.24, pas encore dans l'image
# nginx ; mis à jour seul, sans toucher au reste. À retirer quand l'image de base l'embarque.
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
    && apk del --no-network \
       nginx-module-image-filter nginx-module-xslt nginx-module-geoip nginx-module-njs nginx-module-acme curl \
    && sed -i -e '/^user /d' -e 's|^pid .*|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf \
    && printf '%s\n' 'client_body_temp_path /tmp/client_temp;' 'proxy_temp_path /tmp/proxy_temp;' \
       'fastcgi_temp_path /tmp/fastcgi_temp;' 'uwsgi_temp_path /tmp/uwsgi_temp;' 'scgi_temp_path /tmp/scgi_temp;' \
       > /etc/nginx/conf.d/00-unprivileged.conf

# Lisibles par nginx, modifiables par root seul, quel que soit le contexte de build.
COPY --chmod=0644 default.conf /etc/nginx/conf.d/default.conf
COPY --chmod=0644 errors/maintenance.html /usr/share/nginx/html/maintenance.html
COPY --chmod=0644 errors/system-error.html /usr/share/nginx/html/system-error.html

USER nginx

EXPOSE 8080
