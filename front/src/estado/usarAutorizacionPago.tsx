import React, { useCallback, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import HojaInferior from '../componentes/HojaInferior';
import { BotonFantasma, BotonPrimario } from '../componentes/Botones';
import { authApi } from '../libreria/api';
import { obtenerUltimaCuenta } from '../libreria/tokensSeguros';
import { usarIdioma } from '../i18n/ContextoIdioma';
import { usarTema } from '../tema/ContextoTema';
import { fuentes } from '../tema/estilos';

export function usarAutorizacionPago() {
  const { tema } = usarTema();
  const { t } = usarIdioma();
  const [abierto, setAbierto] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [pendiente, setPendiente] = useState<(() => Promise<void>) | null>(null);

  const solicitar = useCallback(async (accion: () => Promise<void>) => {
    const [hardware, inscrito, cuenta] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      obtenerUltimaCuenta(),
    ]);
    if (hardware && inscrito && cuenta) {
      const resultado = await LocalAuthentication.authenticateAsync({
        promptMessage: t('payment.authenticate'),
        cancelLabel: t('card.cancel'),
        disableDeviceFallback: true,
      });
      if (resultado.success) return accion();
    }
    setPendiente(() => accion);
    setPassword('');
    setError(null);
    setAbierto(true);
  }, [t]);

  const confirmar = async () => {
    if (!password || ocupado || !pendiente) return;
    setOcupado(true);
    setError(null);
    try {
      await authApi.verificarContrasena(password);
      setAbierto(false);
      setPassword('');
      const accion = pendiente;
      setPendiente(null);
      await accion();
    } catch {
      setError(t('payment.passwordError'));
    } finally {
      setOcupado(false);
    }
  };

  const dialogo = (
    <HojaInferior visible={abierto} onClose={() => setAbierto(false)}>
      <Text style={{ fontFamily: fuentes.heading, fontSize: 21, color: tema.tinta }}>{t('payment.confirmTitle')}</Text>
      <Text style={{ marginTop: 8, color: tema.medio }}>{t('payment.confirmBody')}</Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        editable={!ocupado}
        placeholder={t('login.password')}
        accessibilityLabel={t('login.password')}
        returnKeyType="done"
        onSubmitEditing={confirmar}
        style={{ marginTop: 16, borderWidth: 1, borderColor: tema.linea, borderRadius: 14, padding: 14, color: tema.tinta }}
      />
      {error ? <Text accessibilityRole="alert" style={{ marginTop: 8, color: tema.rojo }}>{error}</Text> : null}
      <BotonPrimario label={t('payment.confirm')} disabled={!password || ocupado} onPress={confirmar} style={{ marginTop: 16 }} />
      <BotonFantasma label={t('card.cancel')} disabled={ocupado} onPress={() => setAbierto(false)} style={{ marginTop: 8 }} />
    </HojaInferior>
  );
  return { solicitar, dialogo };
}
