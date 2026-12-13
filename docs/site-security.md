# Operación segura de edunity.me

## Hostinger

- Mantener activo **Forzar HTTPS** en Hostinger. El archivo `.htaccess` redirige el alias conocido `www.edunity.me` a `https://edunity.me` con un destino fijo. No redirigir con encabezados de proxy enviados por el cliente.
- Confirmar con solicitudes HTTPS a los dos hosts y a un recurso real que el CDN sirve las cabeceras nuevas. Una cabecera generada por el CDN no reemplaza la comprobación de la política que entrega el origen: si se publican dos CSP, el navegador aplica ambas.
- HSTS empieza con un día, sin `includeSubDomains` ni `preload`. Aumentar la duración cuando esté confirmada la estabilidad de HTTPS. Si es necesario retirarlo, servir `max-age=0` mediante HTTPS; borrar el archivo no elimina lo que un navegador ya guardó.
- Confirmar que las carpetas de trabajo y el repositorio local no se sirvan en público. Mejor a futuro: desplegar solo los archivos necesarios para la web. No guardar secretos en el repositorio, aun cuando una ruta esté bloqueada.
- El identificador del servidor puede venir del CDN. No simular su ocultación estableciendo un valor falso ni desactivar HTTPS/CDN solo por el aviso.

## CSP y pruebas

La política bloquea formularios HTML nativos (el acceso usa llamadas de Supabase desde JavaScript) y que terceros enmarquen el sitio. Para no romper la interfaz heredada, aún permite manejadores HTML en línea y estilos en línea. Retirarlos requiere migrar primero sus usos a listeners y clases. No usar comodines para arreglar recursos bloqueados.

Al editar el script `theme-preload`, actualizar el hash de la CSP usando el contenido entre etiquetas con saltos de línea LF. Si se actualiza una biblioteca CDN, comprobar su URL exacta e integridad SHA-384 tanto en su inclusión como en CSP.

Prueba de publicación: comprobar portada, formulario de registro, login, recuperación, Tutor, PDF y mapa mental. Si se prueban interacciones que escriben datos, usar un entorno aislado y una cuenta de prueba; las comprobaciones pasivas no requieren enviar formularios reales.

## Formularios y correo

- Revisar los límites efectivos en **Supabase Auth → Rate Limits**. Los límites del navegador o un campo oculto no protegen las llamadas directas al backend.
- Para CAPTCHA, primero aprovisionar las claves del proveedor y configurar los hosts permitidos. Integrar el token en inicio de sesión, registro y recuperación, y la CSP del proveedor. Probar en un entorno separado y luego activar **Bot and Abuse Protection** en Supabase coordinadamente con la publicación del frontend. Activarlo antes de tener los tokens dejaría los formularios sin funcionar. Nunca guardar la clave secreta en HTML o Git.
- Revisar **Leaked password protection** en Supabase Auth y si el plan permite usarlo. No elevar los requisitos de inicio de sesión de usuarios existentes a ciegas.
- SPF de Resend se publica en su subdominio de retorno (`send.edunity.me`); DKIM se publica en el selector de Resend. No duplicar SPF ni añadir un registro al dominio raíz por un resultado del escáner sin revisar primero qué servicios lo usan como dominio SMTP.
- Antes de endurecer DMARC, inventariar emisores y comprobar la alineación en un correo legítimo de cada flujo (confirmación, recuperación, recordatorios, y otros proveedores si existen). Configurar un buzón de informes que se revise. Luego valorar la transición gradual de `p=none` a `p=quarantine`, y finalmente a `p=reject` tras revisar los informes. No aplicar cambios a MX ni a DKIM ya funcionales.

## Privacidad

El aviso público informa sobre el almacenamiento local y el flujo de datos que se observa en la aplicación. Para convertirlo en una política completa, confirmar con el responsable titular los datos de contacto, bases legales, plazos, transferencias, procedimiento para ejercer derechos y requisitos aplicables a menores. No instalar rastreadores para cumplir un puntaje; si se añade medición opcional, revisar el consentimiento y no cargarla antes de la decisión del visitante cuando corresponda.
