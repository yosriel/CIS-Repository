#!/usr/bin/env python3
"""Pruebas unitarias sin conexión a una base ni acceso a credenciales reales."""
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from postgres_cli import conexion, ejecutar


class ConexionPostgresTests(unittest.TestCase):
    def test_decodifica_url_tls_y_no_incluye_la_clave_en_argumentos(self):
        with patch.dict(os.environ, {
            "NEON_DATABASE_URL": "postgresql://novabank:p%40ss%3Aword@db.example.test:5432/novabank?sslmode=verify-full",
        }, clear=False):
            argumentos, entorno = conexion("NEON_DATABASE_URL")

        self.assertIn("db.example.test", argumentos)
        self.assertIn("novabank", argumentos)
        self.assertNotIn("p@ss:word", argumentos)
        self.assertEqual(entorno["PGPASSWORD"], "p@ss:word")
        self.assertEqual(entorno["PGSSLMODE"], "verify-full")

    def test_rechaza_tls_deshabilitado_para_destino_remoto(self):
        with patch.dict(os.environ, {
            "NEON_DATABASE_URL": "postgresql://user:password@db.example.test/novabank?sslmode=disable",
        }, clear=False):
            with self.assertRaisesRegex(ValueError, "exigir TLS"):
                conexion("NEON_DATABASE_URL")

    def test_admite_conexion_local_de_pruebas_sin_tls(self):
        with patch.dict(os.environ, {
            "RESTORE_TARGET_DATABASE_URL": "postgresql://user:password@127.0.0.1/novabank_restore",
        }, clear=False):
            _, entorno = conexion("RESTORE_TARGET_DATABASE_URL")

        self.assertEqual(entorno["PGSSLMODE"], "prefer")

    def test_rechaza_restaurar_en_el_mismo_host_de_origen(self):
        with patch.dict(os.environ, {
            "NEON_DATABASE_URL": "postgresql://user:source@ep-primary.aws.neon.tech/novabank?sslmode=require",
            "RESTORE_TARGET_DATABASE_URL": "postgresql://user:restore@ep-primary.aws.neon.tech/novabank_restore?sslmode=require",
        }, clear=False):
            with self.assertRaisesRegex(ValueError, "host de destino aislado"):
                conexion("RESTORE_TARGET_DATABASE_URL")

    def test_admite_restauracion_en_host_de_otra_rama(self):
        with patch.dict(os.environ, {
            "NEON_DATABASE_URL": "postgresql://user:source@ep-primary.aws.neon.tech/novabank?sslmode=require",
            "RESTORE_TARGET_DATABASE_URL": "postgresql://user:restore@ep-restore.aws.neon.tech/novabank_restore?sslmode=require",
        }, clear=False):
            argumentos, entorno = conexion("RESTORE_TARGET_DATABASE_URL")

        self.assertIn("ep-restore.aws.neon.tech", argumentos)
        self.assertEqual(entorno["PGSSLMODE"], "require")

    def test_comprueba_que_la_base_destino_este_vacia(self):
        with patch.dict(os.environ, {
            "RESTORE_TARGET_DATABASE_URL": "postgresql://user:password@127.0.0.1/novabank_restore",
            "NEON_DATABASE_URL": "",
        }, clear=False), patch("postgres_cli.subprocess.run", return_value=SimpleNamespace(stdout="0\n")) as run:
            ejecutar("check-empty")

        self.assertTrue(run.call_args.kwargs["capture_output"])
        self.assertTrue(any("pg_class" in argumento for argumento in run.call_args.args[0]))

    def test_cancela_la_restauracion_si_la_base_destino_tiene_objetos(self):
        with patch.dict(os.environ, {
            "RESTORE_TARGET_DATABASE_URL": "postgresql://user:password@127.0.0.1/novabank_restore",
            "NEON_DATABASE_URL": "",
        }, clear=False), patch("postgres_cli.subprocess.run", return_value=SimpleNamespace(stdout="2\n")):
            with self.assertRaisesRegex(ValueError, "no está vacía"):
                ejecutar("check-empty")


if __name__ == "__main__":
    unittest.main()
