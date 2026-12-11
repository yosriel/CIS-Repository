const mockEnv = { isLab: false, OPENCV_LOCAL: "0", LAB_FACE_URL: "http://rostro:8080" };
const mockNormalizar = jest.fn((imagen: string) => Promise.resolve(imagen));

jest.mock("../../configuracion/entorno", () => ({ env: mockEnv }));
jest.mock("../../libreria/imagenFacial", () => ({ normalizarImagenFacial: mockNormalizar }));

import { compareFaces } from "./rostro.servicio";

const primera = { base64: "primer-retrato" };
const segunda = { base64: "segundo-retrato" };

describe("comparación facial con OpenCV", () => {
  const fetchMock = jest.fn();
  const fetchOriginal = global.fetch;

  beforeEach(() => {
    mockEnv.isLab = false;
    mockEnv.OPENCV_LOCAL = "1";
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  afterEach(() => { global.fetch = fetchOriginal; });

  it("rechaza cuando el servicio está deshabilitado", async () => {
    mockEnv.OPENCV_LOCAL = "0";
    await expect(compareFaces(primera, segunda)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("compara en loopback y conserva el contrato de respuesta", async () => {
    const dato = { matched: true, confidence: 0.83, threshold: 0.363 };
    fetchMock.mockResolvedValue(Response.json(dato));
    await expect(compareFaces(primera, segunda)).resolves.toEqual(dato);
    expect(fetchMock).toHaveBeenCalledWith(new URL("http://127.0.0.1:8080/compare"), expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ first: primera.base64, second: segunda.base64 }),
    }));
  });

  it("consulta el contenedor interno en el laboratorio", async () => {
    mockEnv.isLab = true;
    mockEnv.OPENCV_LOCAL = "0";
    fetchMock.mockResolvedValue(Response.json({ matched: false, confidence: 0.2, threshold: 0.363 }));
    await expect(compareFaces(primera, segunda)).resolves.toMatchObject({ matched: false });
    expect(fetchMock).toHaveBeenCalledWith(new URL("http://rostro:8080/compare"), expect.anything());
  });

  it("distingue imágenes sin rostro de fallos del comparador", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({}, { status: 422 }));
    fetchMock.mockRejectedValueOnce(new Error("Conexión cerrada"));
    fetchMock.mockResolvedValueOnce(Response.json({ matched: "sí" }));
    await expect(compareFaces(primera, segunda)).rejects.toMatchObject({ status: 422 });
    await expect(compareFaces(primera, segunda)).rejects.toMatchObject({ status: 503 });
    await expect(compareFaces(primera, segunda)).rejects.toMatchObject({ status: 502 });
  });

  it("rechaza el exceso de carga y libera el cupo al terminar", async () => {
    let completar!: (respuesta: Response) => void;
    const respuestaPendiente = new Promise<Response>((resolve) => { completar = resolve; });
    fetchMock.mockReturnValueOnce(respuestaPendiente);
    const resultado = { matched: false, confidence: 0.1, threshold: 0.363 };
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(resultado)));
    const inicial = compareFaces(primera, segunda);
    const segundo = compareFaces(primera, segunda);

    await expect(compareFaces(primera, segunda)).rejects.toMatchObject({ status: 429 });
    completar(Response.json(resultado));
    await Promise.all([inicial, segundo]);
    await expect(compareFaces(primera, segunda)).resolves.toEqual(resultado);
  });
});
