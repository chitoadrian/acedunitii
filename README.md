# AC Edunity

AC Edunity es una plataforma web de gestión académica y apoyo al estudio, desarrollada como proyecto de grado de Informática en la Unidad Educativa Montepiedra.

**Sitio oficial:** [edunity.me](https://edunity.me/) · **Repositorio:** [chitoadrian/acedunitii](https://github.com/chitoadrian/acedunitii)

## Qué puedes hacer

- Organizar materias, tareas, eventos, evaluaciones, calificaciones y asistencia desde el panel del estudiante.
- Gestionar metas, proyectos, etapas y subtareas. El mapa mental de proyectos se puede exportar a PNG o PDF.
- Guardar y consultar recursos en Mochila Digital, con opciones para abrir PDFs y preguntar al Tutor IA.
- Usar el Tutor IA para explicar temas, practicar, repasar, generar fichas de estudio y preparar evaluaciones. Las respuestas pueden incluir notación matemática con KaTeX.
- Revisar actividad, progreso y avisos académicos. Los recordatorios por correo se configuran desde la aplicación; la acción de Google Calendar abre un borrador que el usuario puede revisar y guardar.
- Consultar años lectivos anteriores en modo de solo lectura y generar el reporte del año seleccionado desde **Configuración → Reporte académico**.

La página pública incluye un tutorial y una mascota flotante. Al pasar el puntero sobre el robot, aparece el mensaje letra por letra mientras la mascota teclea. El texto se oculta al retirar el puntero y respeta la preferencia de movimiento reducido.

## Acceso y vista local

En [edunity.me](https://edunity.me/), usa **Registrarse** para crear tu cuenta o **Inicia sesión** si ya tienes una. No hay credenciales demo documentadas para el sitio de producción.

Para revisar la interfaz desde una copia del repositorio, inicia un servidor estático en esa carpeta:

```sh
python -m http.server 8080 --bind 127.0.0.1
```

Abre `http://127.0.0.1:8080/`. No hay compilación del frontend. La vista local no crea por sí sola una base de datos aislada: para pruebas que escriban datos, usa un entorno de pruebas configurado. Las operaciones autenticadas y los servicios externos requieren su propia configuración.

## Arquitectura

- **Frontend:** HTML, CSS y JavaScript; navegación sin recarga entre los módulos autenticados.
- **Backend:** Supabase Auth para cuentas y sesiones, PostgreSQL con políticas RLS para datos académicos y Supabase Storage para recursos.
- **Servicios:** funciones de Supabase para el Tutor IA (Groq) y recordatorios (Resend). Los secretos de servidor no pertenecen al frontend ni deben añadirse al repositorio.
- **PDF:** generación bajo demanda con bibliotecas incluidas localmente; el reporte anual y el mapa mental tienen exportadores separados.
- **Publicación:** sitio estático en Hostinger. Los cambios del frontend siguen el flujo de publicación desde `main`; las migraciones y funciones de Supabase no se aplican al subir el sitio.

## Documentación y pruebas

- [Guía técnica](GUIA_TECNICA.html), [inicio rápido](INICIO_RAPIDO.txt), [funciones](FEATURES.txt) e [índice de archivos](INDEX.txt).
- [Años lectivos](docs/academic-years.md), [reportes académicos](docs/annual-academic-reports.md) y [activos de marca](docs/branding.md).
- [Operación segura del sitio](docs/site-security.md) y [política de privacidad](https://edunity.me/privacidad.html).

Con una versión moderna de Node.js, las pruebas del frontend se pueden ejecutar sin tocar datos de producción. La suite completa necesita resolver `acorn` y `@electric-sql/pglite`; el guion de navegador separado tiene requisitos adicionales descritos en la documentación.

```sh
node --check app.js
node --test tests/*.test.cjs tests/*.test.mjs
```

Este repositorio contiene el código, sus recursos y documentación técnica. El documento académico y las fichas personales de la institución no se publican aquí.
