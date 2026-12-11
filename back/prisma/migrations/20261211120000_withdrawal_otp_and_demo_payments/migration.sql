ALTER TYPE "proposito_otp" ADD VALUE 'WITHDRAWAL';

ALTER TABLE "cuentas" ADD COLUMN "deuda_demo_cargada" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "proveedores_servicio" ("id", "clave", "nombre", "categoria", "icono", "icono_fondo", "icono_color", "etiqueta_campo", "placeholder_campo")
SELECT gen_random_uuid()::text, demo.clave, demo.nombre, demo.categoria::"categoria_proveedor",
    demo.icono, '#EDF2F8', '#133A63', 'Número de suministro', '10000002'
FROM (VALUES
    ('luz-demo', 'Electricidad (demo)', 'LUZ', 'bolt'),
    ('agua-demo', 'Agua (demo)', 'AGUA', 'water-drop'),
    ('gas-demo', 'Gas (demo)', 'GAS', 'local-fire-department'),
    ('movil-demo', 'Telefonía (demo)', 'MOVIL', 'smartphone'),
    ('cable-demo', 'Internet y cable (demo)', 'CABLE', 'wifi')
) AS demo(clave, nombre, categoria, icono)
WHERE NOT EXISTS (
    SELECT 1 FROM "proveedores_servicio" actual
    WHERE actual."categoria" = demo.categoria::"categoria_proveedor" AND actual."activo"
)
ON CONFLICT ("clave") DO NOTHING;

INSERT INTO "suministros_demo" ("proveedor", "numero_suministro", "monto", "fecha_vencimiento")
SELECT "clave", '10000002',
    CASE "categoria"
        WHEN 'LUZ' THEN 83.50
        WHEN 'AGUA' THEN 42.80
        WHEN 'GAS' THEN 26.20
        WHEN 'MOVIL' THEN 49.90
        ELSE 59.90
    END,
    CURRENT_TIMESTAMP + INTERVAL '30 days'
FROM "proveedores_servicio"
WHERE "activo"
ON CONFLICT ("proveedor", "numero_suministro") DO NOTHING;
