"""Pruebas locales del formato de métricas de Render sin credenciales ni red."""
import unittest
from unittest.mock import patch

from observar_render import ejecutar, maxima_muestra, muestras


class FormatoMetricasRenderTests(unittest.TestCase):
    def test_admite_etiquetas_en_lista_y_objeto(self):
        entrada = [
            {"labels": [{"field": "service", "value": "srv-test"}],
             "values": [{"timestamp": "2026-12-11T10:00:00Z", "value": 2.5, "unit": "CPU"}]},
            {"labels": {"statusCode": "200"},
             "values": [{"timestamp": "2026-12-11T10:00:00Z", "value": 4, "unit": "count"}]},
        ]
        salida = muestras(entrada)
        self.assertEqual(len(salida), 2)
        self.assertEqual(salida[0]["etiquetas"]["service"], "srv-test")
        self.assertEqual(salida[1]["etiquetas"]["statusCode"], "200")

    def test_descarta_valores_no_finitos_y_calcula_muestra_maxima(self):
        salida = muestras([{"labels": [], "values": [
            {"value": "1.0", "unit": "MiB"},
            {"value": "NaN", "unit": "MiB"},
            {"value": "3.0", "unit": "MiB"},
        ]}])
        self.assertEqual(len(salida), 2)
        self.assertEqual(maxima_muestra(salida)["valor"], 3)

    def test_admite_formato_de_respuesta_con_points(self):
        salida = muestras({"http": 200, "series": [{"unit": "cpu", "points": [
            {"timestamp": "2026-12-11T10:00:00Z", "value": 0.05},
        ]}]})
        self.assertEqual(salida[0]["unidad"], "cpu")
        self.assertEqual(salida[0]["valor"], 0.05)

    def test_resumen_compara_cpu_y_memoria_con_sus_limites(self):
        api_respuestas = {
            "cpu": [{"unit": "cpu", "points": [{"value": 0.12, "timestamp": "2026-12-11T10:00:00Z"}]}],
            "cpu-limit": [{"unit": "cpu", "points": [{"value": 0.15, "timestamp": "2026-12-11T10:00:00Z"}]}],
            "memory": [{"unit": "bytes", "points": [{"value": 500, "timestamp": "2026-12-11T10:00:00Z"}]}],
            "memory-limit": [{"unit": "bytes", "points": [{"value": 1000, "timestamp": "2026-12-11T10:00:00Z"}]}],
            "disk-usage": [],
            "bandwidth": [],
            "http-requests": [],
        }
        with patch("observar_render.API_KEY", "fake"), \
             patch("observar_render.SERVICE_ID", "srv-test1234"), \
             patch("observar_render.consultar", side_effect=lambda endpoint, _inicio, _fin: api_respuestas[endpoint]):
            resultado = ejecutar()

        self.assertEqual(resultado["cpu_porcentaje_del_limite"], 80)
        self.assertEqual(resultado["memoria_porcentaje_del_limite"], 50)
        self.assertEqual(resultado["alertas"], [])


if __name__ == "__main__":
    unittest.main()
