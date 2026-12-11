import sharp from "sharp";

const publicId = "novabank/face-references/usuario-1";
const upload = jest.fn().mockResolvedValue({ public_id: publicId });
const enlaceTemporal = "https://api.cloudinary.com/v1_1/test-cloud/image/download";
const privateDownloadUrl = jest.fn().mockReturnValue(enlaceTemporal);

jest.mock("cloudinary", () => ({
  v2: {
    config: jest.fn(),
    uploader: { upload },
    utils: { private_download_url: privateDownloadUrl },
  },
}));

jest.mock("../configuracion/entorno", () => ({
  env: {
    CLOUDINARY_CLOUD_NAME: "test-cloud",
    CLOUDINARY_API_KEY: "test-key",
    CLOUDINARY_API_SECRET: "test-secret",
  },
}));

import { descargarReferenciaFacial, subirReferenciaFacial, urlTemporalReferenciaFacial } from "./cloudinary";

describe("almacenamiento de referencias faciales", () => {
  it("normaliza la imagen y guarda una referencia a un recurso autenticado", async () => {
    const imagen = await sharp({ create: { width: 5, height: 5, channels: 3, background: "white" } }).png().toBuffer();
    await expect(subirReferenciaFacial(`data:image/png;base64,${imagen.toString("base64")}`, "usuario-1"))
      .resolves.toBe(`cloudinary-auth:${publicId}`);

    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/^data:image\/jpeg;base64,/),
      expect.objectContaining({
        folder: "novabank/face-references",
        public_id: "usuario-1",
        overwrite: true,
        resource_type: "image",
        type: "authenticated",
      })
    );
  });

  it("rechaza imágenes inválidas antes de llamar al proveedor", async () => {
    upload.mockClear();
    const texto = Buffer.from("No es una imagen").toString("base64");
    await expect(subirReferenciaFacial(texto, "usuario-1")).rejects.toMatchObject({ status: 422 });
    expect(upload).not.toHaveBeenCalled();
  });

  it("crea un acceso firmado de corta duración para la comparación en el servidor", () => {
    expect(urlTemporalReferenciaFacial(`cloudinary-auth:${publicId}`)).toBe(enlaceTemporal);
    expect(privateDownloadUrl).toHaveBeenCalledWith(publicId, "jpg", expect.objectContaining({
      type: "authenticated",
      expires_at: expect.any(Number),
    }));
  });

  it("mantiene disponibles las referencias anteriores mientras se migran", () => {
    expect(urlTemporalReferenciaFacial("https://res.cloudinary.com/test-cloud/anterior")).toBe("https://res.cloudinary.com/test-cloud/anterior");
  });

  it("descarga la referencia autenticada sin seguir redirecciones", async () => {
    const fetchMock = jest.spyOn(global, "fetch")
      .mockResolvedValue(new Response(Uint8Array.of(1, 2, 3)));
    try {
      await expect(descargarReferenciaFacial(`cloudinary-auth:${publicId}`)).resolves.toBe("AQID");
      expect(fetchMock).toHaveBeenCalledWith(new URL(enlaceTemporal), expect.objectContaining({ redirect: "error" }));
    } finally {
      fetchMock.mockRestore();
    }
  });

  it("rechaza referencias fuera de Cloudinary antes de abrir una conexión", async () => {
    const fetchMock = jest.spyOn(global, "fetch");
    try {
      await expect(descargarReferenciaFacial("https://cdn.example.test/anterior")).rejects.toMatchObject({ status: 503 });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      fetchMock.mockRestore();
    }
  });
});
