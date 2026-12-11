import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import PantallaCapturaDni from '../../src/pantallas/auth/PantallaCapturaDni';
import { crearEstadoAppMock } from '../../test-utils/mockEstadoApp';
import { renderConProveedores } from '../../test-utils/renderConProveedores';

const mockEstado = crearEstadoAppMock();
const mockRequestPermission = jest.fn(async () => ({ granted: true }));
const mockCapturar = jest.fn();
const mockLeerReverso = jest.fn();
const mockReplace = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), replace: mockReplace }),
}));

jest.mock('../../src/estado/ContextoEstadoApp', () => ({
  usarEstadoApp: () => mockEstado,
}));

jest.mock('expo-camera', () => {
  const react = jest.requireActual<typeof React>('react');
  return {
    CameraView: react.forwardRef((_props: unknown, ref: React.Ref<unknown>) => {
      react.useImperativeHandle(ref, () => ({ takePictureAsync: mockCapturar }));
      return null;
    }),
    useCameraPermissions: () => [{ granted: true }, mockRequestPermission],
  };
});

jest.mock('expo-file-system', () => ({ File: jest.fn(() => ({ delete: jest.fn() })) }));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
  impactAsync: async () => {},
  notificationAsync: async () => {},
}));

jest.mock('../../src/libreria/dniOcr', () => ({
  analizarFrenteDni: async () => ({ dni: '00000001', age: 30 }),
  analizarReversoDni: (uri: string) => mockLeerReverso(uri),
}));

describe('<PantallaCapturaDni /> cámara concedida', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCapturar.mockResolvedValue({ uri: 'file:///camera.jpeg', base64: 'foto-ficticia' });
  });

  test('muestra instrucciones de frente y tomar foto', async () => {
    await renderConProveedores(<PantallaCapturaDni />);
    expect(await screen.findByText(/Coloca el frente de tu DNI/)).toBeTruthy();
    expect(screen.getByText('Tomar foto')).toBeTruthy();
  });

  test('continúa si la lectura MRZ del reverso coincide con el frente', async () => {
    mockLeerReverso.mockResolvedValue('00000001');
    await renderConProveedores(<PantallaCapturaDni />);
    await act(async () => { fireEvent.press(screen.getByText('Tomar foto')); });
    const boton = await screen.findByText('Leer reverso');
    await act(async () => { fireEvent.press(boton); });
    await waitFor(() => expect(mockEstado.setDniEscaneado).toHaveBeenCalledWith({ dni: '00000001' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('Register'));
  });

  test('permite reintentar cuando se presenta otro documento por el reverso', async () => {
    mockLeerReverso.mockResolvedValue('00000002');
    await renderConProveedores(<PantallaCapturaDni />);
    await act(async () => { fireEvent.press(screen.getByText('Tomar foto')); });
    const boton = await screen.findByText('Leer reverso');
    await act(async () => { fireEvent.press(boton); });
    expect(await screen.findByText(/no coincide con el del frente/)).toBeTruthy();
    expect(mockEstado.setDniEscaneado).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
