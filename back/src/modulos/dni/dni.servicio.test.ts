const mockEnv: { DNI_PROVIDER_TOKEN: string | undefined } = { DNI_PROVIDER_TOKEN: undefined };

jest.mock("../../configuracion/entorno", () => ({ env: mockEnv }));

import { consultarDni, verificarDniRegistro } from "./dni.servicio";

describe("servicio de consulta DNI", () => {
  const fetchOriginal = global.fetch;

  beforeEach(() => { mockEnv.DNI_PROVIDER_TOKEN = undefined; });

  afterEach(() => {
    global.fetch = fetchOriginal;
    jest.restoreAllMocks();
  });

  it("rechaza la consulta cuando el proveedor no está configurado", async () => {
    await expect(consultarDni("12345678")).rejects.toMatchObject({ status: 503 });
  });

  it("normaliza una respuesta exitosa del proveedor", async () => {
    mockEnv.DNI_PROVIDER_TOKEN = "test-token";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        first_name: "Ana",
        first_last_name: "Perez",
        second_last_name: "Lopez",
      }),
    }) as typeof fetch;

    await expect(consultarDni("12345678")).resolves.toEqual({
      dni: "12345678",
      nombres: "Ana",
      apellidoPaterno: "Perez",
      apellidoMaterno: "Lopez",
      fullName: "Ana Perez Lopez",
    });
  });

  it.each([
    [404, 404],
    [429, 429],
    [500, 502],
  ])("mapea respuestas HTTP %s a ErrorHttp %s", async (status, expectedStatus) => {
    mockEnv.DNI_PROVIDER_TOKEN = "test-token";
    global.fetch = jest.fn().mockResolvedValue({
      ok: status < 400 ? true : false,
      status,
      json: async () => ({}),
    }) as typeof fetch;

    await expect(consultarDni("12345678")).rejects.toMatchObject({ status: expectedStatus });
  });

  it("acepta el mismo nombre con espacios, tildes y orden de captura distintos", async () => {
    mockEnv.DNI_PROVIDER_TOKEN = "test-token";
    global.fetch = jest.fn().mockImplementation(async () => Response.json({
      document_number: "00000000", first_name: "Ana", first_last_name: "Pérez", second_last_name: "López",
    }));
    await expect(verificarDniRegistro("00000000", "  loPez  ana   perez ")).rejects.toMatchObject({ status: 422 });
    await expect(verificarDniRegistro("00000000", "  perez loPez   Ana ")).resolves.toBeUndefined();
  });

  it("usa la misma respuesta si el documento no existe o el titular es distinto", async () => {
    mockEnv.DNI_PROVIDER_TOKEN = "test-token";
    global.fetch = jest.fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ full_name: "Ana de Prueba" }));
    const error = { status: 422, message: "El DNI y el nombre no coinciden. Revisa los datos de tu documento." };
    await expect(verificarDniRegistro("00000000", "Otro titular")).rejects.toMatchObject(error);
    await expect(verificarDniRegistro("00000000", "Otro titular")).rejects.toMatchObject(error);
  });
});
