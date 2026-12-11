// El código de barras del reverso del DNI peruano real (RENIEC) es un
// símbolo PDF417. Su contenido es texto plano delimitado por "@". El
// formato ha cambiado entre revisiones de la tarjeta, así que se procesa a
// la defensiva: se intenta el orden de campos comúnmente documentado que
// usa el DNIe azul actual, y siempre se recurre como respaldo a extraer un
// documento nacional de 8 dígitos del contenido crudo, para que el escaneo
// siga funcionando contra cualquier tarjeta real aunque un campo cambie de
// lugar.
export type DatosDni = {
  raw: string;
  dni?: string;
  apellidoPaterno?: string;
  apellidoMaterno?: string;
  nombres?: string;
  fullName?: string;
};

export type DatosDniCapturado = Omit<DatosDni, 'raw'>;

// TD1 de la OACI. El dígito de control comprueba los nueve caracteres del
// documento, incluido el relleno o el noveno carácter impreso.
export function leerDniMrz(texto: string): string | null {
  const normalizado = texto.toUpperCase().replace(/[‹«⟨]/g, '<').replace(/\s/g, '');
  const conversion: Record<string, string> = {
    O: '0', I: '1', L: '1', S: '5', B: '8', Z: '2',
  };
  const numerico = (s: string) => s.replace(/[OILSBZ]/g, (c) => conversion[c]);
  for (const [, documento, ultimo, control] of normalizado.matchAll(/[I1L][<D]PER([0-9OILSBZ]{8})([0-9OILSBZ<])([0-9OILSBZ])/g)) {
    const dni = numerico(documento);
    const valor = dni + numerico(ultimo);
    const pesos = [7, 3, 1];
    const suma = [...valor].reduce((total, c, i) => total + (c === '<' ? 0 : Number(c)) * pesos[i % 3], 0);
    if (suma % 10 === Number(numerico(control))) return dni;
  }
  return null;
}

export function analizarCodigoBarrasDni(crudo: string): DatosDni {
  const limpio = crudo.trim();
  const partes = limpio.split('@');

  if (partes.length >= 6) {
    const [apellidoPaterno, apellidoMaterno, nombres, , , dni] = partes;
    const seVeValido = /^\d{8}$/.test((dni || '').trim());
    if (seVeValido) {
      const nombreCompleto = [nombres, apellidoPaterno, apellidoMaterno]
        .filter(Boolean)
        .map((s) => s?.trim())
        .join(' ');
      return {
        raw: limpio,
        dni: dni.trim(),
        apellidoPaterno: apellidoPaterno?.trim(),
        apellidoMaterno: apellidoMaterno?.trim(),
        nombres: nombres?.trim(),
        fullName: nombreCompleto,
      };
    }
  }

  const coincidenciaDigitos = limpio.match(/\b\d{8}\b/);
  return { raw: limpio, dni: coincidenciaDigitos ? coincidenciaDigitos[0] : undefined };
}
