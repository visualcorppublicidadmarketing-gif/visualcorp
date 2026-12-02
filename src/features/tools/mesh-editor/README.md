# Mesh Editor compartido

El editor oficial se abre en /operaciones/herramientas/solidos-3d. La ruta anterior redirige al editor oficial. Los archivos .vcparam.json pertenecen al formato anterior y se conservan como originales.

En React, importa MeshEditor desde src/features/tools/mesh-editor/MeshEditor y úsalo así:

```tsx
<MeshEditor />
<MeshEditor mode="viewer" modelUrl="/assets/modelos/pieza.glb" title="Vista de la pieza" />
```

Para una app fuera de la Suite, incrusta /assets/mesh-editor/index.html en un iframe y añade el fragmento #mode=viewer&model= con la URL HTTPS del modelo codificada con URLSearchParams. El servidor de modelos debe permitir CORS desde el origen del visor. Los modelos privados requieren una URL que el navegador pueda leer. El visor permite orbitar y acercar con ratón, tacto y teclado.

La barra de modelado incorpora encuadre, vistas ortográficas, cuadrícula, paso de ajuste, malla alámbrica, cotas de selección y alineación de orígenes. La selección se indica mediante una caja sin resplandor. Las cotas corresponden a los ejes de la escena y se muestran en unidades del modelo.

## Actualizar ambas modalidades

La versión servida procede de Mesh Editor 1.8.0, commit 2cabc6d8b4a66db84dc3d62c11c3a776f7035ec4 de https://github.com/peer2p/mesheditor. En el clon local instala con npm ci y compila:

```powershell
npx.cmd --no-install webpack --config webpack.lib.config.js --config-name lib-standalone-element --no-devtool
```

Copia el bundle y su aviso de licencia de dist-lib/standalone junto con LICENSE de origen a un directorio con el commit corto dentro de public/assets/mesh-editor. Actualiza solo la referencia del bundle en index.html y sincroniza los recursos originales de promptImages cuando cambien. Publicar la Suite actualiza todos los usos que apunten al iframe estable. El artefacto web no incluye el puente local de IA.
