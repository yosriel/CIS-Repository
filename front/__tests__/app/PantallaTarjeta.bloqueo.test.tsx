import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import PantallaTarjeta from '../../src/pantallas/app/PantallaTarjeta';
import { crearEstadoAppMock } from '../../test-utils/mockEstadoApp';
import { renderConProveedores } from '../../test-utils/renderConProveedores';

const mockEstado = crearEstadoAppMock();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

jest.mock('../../src/estado/ContextoEstadoApp', () => ({
  usarEstadoApp: () => mockEstado,
}));

describe('<PantallaTarjeta /> bloqueo', () => {
  test('interruptor abre confirmación y bloquea', async () => {
    mockEstado.tarjetaBloqueada = false;
    mockEstado.solicitarBloqueoTarjeta.mockClear();
    await renderConProveedores(<PantallaTarjeta />);
    fireEvent.press(await screen.findByLabelText('interruptor'));
    expect(await screen.findByText('Ingresa el código enviado a tu correo para confirmar el cambio de estado de la tarjeta.')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('Código de correo'), '123456');
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar bloqueo' }));
    await waitFor(() => expect(mockEstado.solicitarBloqueoTarjeta).toHaveBeenCalledWith(true, '123456'));
  });

  test('desbloqueo cuando está bloqueada', async () => {
    mockEstado.tarjetaBloqueada = true;
    mockEstado.solicitarBloqueoTarjeta.mockClear();
    await renderConProveedores(<PantallaTarjeta />);
    expect(await screen.findByText('Tu tarjeta está bloqueada')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('interruptor'));
    expect(await screen.findByText('Ingresa el código enviado a tu correo para confirmar el cambio de estado de la tarjeta.')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('Código de correo'), '123456');
    fireEvent.press(screen.getByRole('button', { name: 'Confirmar desbloqueo' }));
    await waitFor(() => expect(mockEstado.solicitarBloqueoTarjeta).toHaveBeenCalledWith(false, '123456'));
  });
});
