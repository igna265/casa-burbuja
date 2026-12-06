Modelos GLB opcionales (CC0 recomendados: Kenney Furniture Kit, Quaternius).
1. Copia aquí los .glb que quieras usar.
2. Crea manifest.json asignando cada mueble del catálogo a su archivo, por ejemplo:
   { "sofa": { "file": "loungeSofa.glb", "rotY": 0 }, "bed": { "file": "bedDouble.glb", "rotY": 180 } }
   rotY gira el modelo para que su frente mire a +z; "scale" opcional (1 = ajustar a la huella).
Ids del catálogo: bed, sofa, chair, table, stove, fridge, sink, shower, tv, arcade, stereo, pc, flightcase, bookshelf, plant, lavalamp, rug.
Sin manifest.json el juego usa los modelos procedurales.
