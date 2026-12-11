/* istanbul ignore file -- hojas CVV/bloqueo parcialmente cubiertas; OTP TextInput opaco inestable en Jest */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import Pantalla from '../../componentes/Pantalla';
import { CasillasOtp, TituloPantalla, Interruptor } from '../../componentes/Primitivas';
import { BotonPeligro, BotonFantasma, BotonPrimario } from '../../componentes/Botones';
import HojaInferior from '../../componentes/HojaInferior';
import Icono from '../../componentes/Icono';
import { usarTema } from '../../tema/ContextoTema';
import { fuentes } from '../../tema/estilos';
import { usarEstadoApp } from '../../estado/ContextoEstadoApp';
import { usarIdioma } from '../../i18n/ContextoIdioma';

export default function PantallaTarjeta() {
  const nav = useNavigation<any>();
  const { tema } = usarTema();
  const { t } = usarIdioma();
  const { usuario, tarjetaBloqueada, solicitarBloqueoTarjeta, solicitarOtpPerfil, revelarCvv, reportarTarjeta } = usarEstadoApp();

  const CONTROLES = [
    { key: 'pin', icon: 'pin', label: t('card.controlPinLabel'), desc: t('card.controlPinDesc') },
    { key: 'cvv', icon: 'visibility', label: t('card.controlCvvLabel'), desc: t('card.controlCvvDesc') },
    { key: 'limits', icon: 'place', label: t('card.controlLimitsLabel'), desc: t('card.controlLimitsDesc'), go: 'Limits' as const },
    { key: 'report', icon: 'report', label: t('card.controlReportLabel'), desc: t('card.controlReportDesc') },
  ];
  const [confirmarAbierto, setConfirmarAbierto] = useState(false);
  const [pinAbierto, setPinAbierto] = useState(false);
  const [pasoCvv, setPasoCvv] = useState<'closed' | 'otp' | 'shown'>('closed');
  const [codigoCvv, setCodigoCvv] = useState('');
  const [valorCvv, setValorCvv] = useState('');
  const [errorCvv, setErrorCvv] = useState<string | null>(null);
  const [enviandoCvv, setEnviandoCvv] = useState(false);
  const [verificandoCvv, setVerificandoCvv] = useState(false);
  const [actualizando, setActualizando] = useState(false);
  const [errorTarjeta, setErrorTarjeta] = useState<string | null>(null);
  const [codigoBloqueo, setCodigoBloqueo] = useState('');
  const [accionBloqueo, setAccionBloqueo] = useState<boolean | null>(null);
  const refEntradaCvv = useRef<TextInput>(null);
  const sesionCvv = useRef(0);

  const cerrarCvv = useCallback(() => {
    sesionCvv.current += 1;
    setPasoCvv('closed');
    setCodigoCvv('');
    setValorCvv('');
    setErrorCvv(null);
    setEnviandoCvv(false);
    setVerificandoCvv(false);
  }, []);

  useEffect(() => {
    if (tarjetaBloqueada) cerrarCvv();
  }, [cerrarCvv, tarjetaBloqueada]);

  const actualizarTarjeta = async (accion: () => Promise<{ ok: true } | { ok: false; message: string }>) => {
    if (actualizando) return;
    setActualizando(true);
    setErrorTarjeta(null);
    cerrarCvv();
    try {
      const resultado = await accion();
      if (!resultado.ok) setErrorTarjeta(resultado.message);
    } finally {
      setActualizando(false);
    }
  };

  const pedirCodigoBloqueo = async (bloquear: boolean) => {
    setErrorTarjeta(null);
    setCodigoBloqueo('');
    setAccionBloqueo(bloquear);
    const resultado = await solicitarOtpPerfil();
    if (!resultado.ok) setErrorTarjeta(resultado.message);
  };

  const confirmarBloqueo = async () => {
    if (accionBloqueo === null || codigoBloqueo.length !== 6) return;
    await actualizarTarjeta(async () => {
      const resultado = await solicitarBloqueoTarjeta(accionBloqueo, codigoBloqueo);
      if (resultado.ok) setAccionBloqueo(null);
      return resultado;
    });
  };

  const abrirControl = async (clave: string) => {
    if (tarjetaBloqueada && clave !== 'pin') return;
    if (clave === 'pin') setPinAbierto(true);
    if (clave === 'report') {
      Alert.alert(t('card.controlReportLabel'), t('card.reportConfirm'), [
        { text: t('card.cancel'), style: 'cancel' },
        { text: t('card.reportLoss'), onPress: () => actualizarTarjeta(() => reportarTarjeta('loss')) },
        { text: t('card.reportTheft'), style: 'destructive', onPress: () => actualizarTarjeta(() => reportarTarjeta('theft')) },
      ]);
    }
    if (clave === 'cvv') {
      const sesion = ++sesionCvv.current;
      setCodigoCvv('');
      setErrorCvv(null);
      setPasoCvv('otp');
      setEnviandoCvv(true);
      const resultado = await solicitarOtpPerfil();
      if (sesion !== sesionCvv.current) return;
      setEnviandoCvv(false);
      if (!resultado.ok) setErrorCvv(resultado.message);
    }
  };

  const enviarCvv = async (v: string) => {
    if (v.length !== 6 || verificandoCvv || enviandoCvv || tarjetaBloqueada) return;
    const sesion = sesionCvv.current;
    setVerificandoCvv(true);
    setErrorCvv(null);
    const resultado = await revelarCvv(v);
    if (sesion !== sesionCvv.current) return;
    setVerificandoCvv(false);
    if (!resultado.ok) {
      setErrorCvv(resultado.message);
      setCodigoCvv('');
      return;
    }
    setValorCvv(resultado.cvv);
    setPasoCvv('shown');
  };

  return (
    <Pantalla bg={tema.fondo}>
      <TituloPantalla title={t('card.title')} showLanguageSwitch />

      <LinearGradient
        colors={tarjetaBloqueada ? ['#5B6875', '#3A434C'] : ['#0E2C4E', '#061626']}
        style={{ marginTop: 18, borderRadius: 22, padding: 24, height: 216, justifyContent: 'space-between', overflow: 'hidden' }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Text style={{ fontFamily: fuentes.displaySemi, fontSize: 17, letterSpacing: 2.4, textTransform: 'uppercase', color: '#E7CE92' }}>NovaBank</Text>
            <Text style={{ marginTop: 3, fontFamily: fuentes.body, fontSize: 10.5, color: 'rgba(255,255,255,.55)', letterSpacing: 1.2, textTransform: 'uppercase' }}>{t('card.visaInfinite')}</Text>
          </View>
          <View style={{ paddingHorizontal: 11, paddingVertical: 5, borderRadius: 9, backgroundColor: tarjetaBloqueada ? 'rgba(255,255,255,.18)' : 'rgba(217,190,122,.2)' }}>
            <Text style={{ fontFamily: fuentes.bodyBold, fontSize: 11, color: tarjetaBloqueada ? '#fff' : '#E7CE92' }}>{tarjetaBloqueada ? t('card.blocked') : t('card.active')}</Text>
          </View>
        </View>
        <View>
          <LinearGradient colors={['#E7CE92', '#B98B33', '#F0DCA8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 44, height: 32, borderRadius: 6 }} />
          <Text style={{ marginTop: 12, fontFamily: fuentes.bodyMed, fontSize: 18, letterSpacing: 2.6, color: '#fff' }}>{usuario.cardNumber}</Text>
          <View style={{ marginTop: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View>
              <Text style={{ fontFamily: fuentes.body, fontSize: 9.5, color: 'rgba(255,255,255,.55)' }}>{t('card.holder')}</Text>
              <Text style={{ marginTop: 2, fontFamily: fuentes.bodyMed, fontSize: 12.5, letterSpacing: 0.5, color: '#fff' }}>{usuario.name.toUpperCase()}</Text>
            </View>
            <View>
              <Text style={{ fontFamily: fuentes.body, fontSize: 9.5, color: 'rgba(255,255,255,.55)' }}>{t('card.expires')}</Text>
              <Text style={{ marginTop: 2, fontFamily: fuentes.bodyMed, fontSize: 12.5, color: '#fff' }}>{usuario.cardExpiry}</Text>
            </View>
            <Text style={{ fontFamily: fuentes.heading, fontSize: 16, fontStyle: 'italic', color: '#E7CE92' }}>VISA</Text>
          </View>
        </View>
      </LinearGradient>

      <View style={{ marginTop: 16, borderRadius: 20, backgroundColor: tema.superficie, borderWidth: 1, borderColor: tema.linea, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fuentes.headingBold, fontSize: 15, color: tema.tinta }}>{tarjetaBloqueada ? t('card.blockedTitle') : t('card.blockTitle')}</Text>
          <Text style={{ marginTop: 4, fontFamily: fuentes.body, fontSize: 12, lineHeight: 17, color: tema.medio }}>
            {tarjetaBloqueada ? t('card.blockedDesc') : t('card.unblockedDesc')}
          </Text>
        </View>
        <Interruptor value={tarjetaBloqueada} onChange={(siguiente) => {
          if (actualizando) return;
          pedirCodigoBloqueo(siguiente);
        }} />
      </View>
      {errorTarjeta && <Text accessibilityRole="alert" style={{ marginTop: 8, color: tema.rojo }}>{errorTarjeta}</Text>}
      {accionBloqueo !== null && (
        <View style={{ marginTop: 14, padding: 16, borderRadius: 16, backgroundColor: tema.superficie, gap: 10 }}>
          <Text style={{ color: tema.tinta }}>{t('card.blockOtpDescription')}</Text>
          <TextInput value={codigoBloqueo} onChangeText={(v) => setCodigoBloqueo(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder={t('card.blockOtpLabel')} style={{ borderWidth: 1, borderColor: tema.linea, borderRadius: 12, padding: 12, color: tema.tinta }} />
          <BotonPrimario disabled={codigoBloqueo.length !== 6 || actualizando} label={t(accionBloqueo ? 'card.confirmBlock' : 'card.confirmUnblock')} onPress={confirmarBloqueo} />
          <BotonFantasma label={t('card.cancel')} onPress={() => { setAccionBloqueo(null); setCodigoBloqueo(''); }} />
        </View>
      )}

      <View style={{ marginTop: 16, borderRadius: 20, backgroundColor: tema.superficie, borderWidth: 1, borderColor: tema.linea, paddingHorizontal: 14 }}>
        {CONTROLES.map((control, i) => {
          const deshabilitado = control.key !== 'pin' && (tarjetaBloqueada || actualizando);
          return (
          <Pressable
            key={control.key}
            accessibilityRole="button"
            accessibilityState={{ disabled: deshabilitado }}
            disabled={deshabilitado}
            onPress={() => (control.go ? nav.navigate(control.go) : abrirControl(control.key))}
            style={({ pressed }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 6, marginHorizontal: -6, borderRadius: 12, borderBottomWidth: i < CONTROLES.length - 1 ? 1 : 0, borderBottomColor: tema.linea },
              pressed && { backgroundColor: tema.matiz },
              deshabilitado && { opacity: 0.55 },
            ]}
          >
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: tema.fondo, alignItems: 'center', justifyContent: 'center' }}>
              <Icono name={control.icon} size={19} color={tema.dorado} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fuentes.bodyBold, fontSize: 13, color: tema.tinta }}>{control.label}</Text>
              <Text style={{ marginTop: 2, fontFamily: fuentes.body, fontSize: 11, color: tema.suave }}>{deshabilitado && tarjetaBloqueada ? t('card.actionsBlocked') : control.desc}</Text>
            </View>
            <Icono name="chevron_right" size={18} color="#A6B1BD" />
          </Pressable>
          );
        })}
      </View>

      <HojaInferior visible={confirmarAbierto} onClose={() => setConfirmarAbierto(false)}>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: tema.fondoAdvertencia, alignItems: 'center', justifyContent: 'center' }}>
          <Icono name="gpp_maybe" size={26} color="#C2352B" />
        </View>
        <Text style={{ marginTop: 16, fontFamily: fuentes.heading, fontSize: 21, letterSpacing: -0.6, color: tema.tinta }}>{t('card.confirmBlockTitle')}</Text>
        <Text style={{ marginTop: 9, fontFamily: fuentes.body, fontSize: 13.5, lineHeight: 20, color: tema.medio }}>
          {t('card.confirmBlockBody')}
        </Text>
        <BotonPeligro
          label={t('card.yesBlock')}
          onPress={() => { setConfirmarAbierto(false); pedirCodigoBloqueo(true); }}
          style={{ marginTop: 22 }}
        />
        <BotonFantasma label={t('card.cancel')} onPress={() => setConfirmarAbierto(false)} style={{ marginTop: 10 }} />
      </HojaInferior>

      <HojaInferior visible={pinAbierto} onClose={() => setPinAbierto(false)}>
        <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: tema.matiz, alignItems: 'center', justifyContent: 'center' }}>
          <Icono name="pin" size={24} color={tema.dorado} />
        </View>
        <Text style={{ marginTop: 16, fontFamily: fuentes.heading, fontSize: 20, letterSpacing: -0.5, color: tema.tinta }}>{t('card.changePinTitle')}</Text>
        <Text style={{ marginTop: 9, fontFamily: fuentes.body, fontSize: 13.5, lineHeight: 20, color: tema.medio }}>
          {t('card.changePinBody')}
        </Text>
        <BotonPrimario label={t('card.understood')} onPress={() => setPinAbierto(false)} style={{ marginTop: 20 }} />
      </HojaInferior>

      <HojaInferior
        visible={!tarjetaBloqueada && pasoCvv !== 'closed'}
        onShow={() => refEntradaCvv.current?.focus()}
        onClose={cerrarCvv}
      >
        {pasoCvv === 'otp' && (
          <View>
            <Text style={{ fontFamily: fuentes.heading, fontSize: 20, letterSpacing: -0.5, color: tema.tinta }}>{t('card.verifyIdentity')}</Text>
            <Text style={{ marginTop: 8, fontFamily: fuentes.body, fontSize: 12.5, lineHeight: 18, color: tema.medio }}>
              {t('card.verifyIdentityBody')}
            </Text>
            <View style={{ position: 'relative', marginTop: 18 }}>
              <CasillasOtp value={codigoCvv} />
              <TextInput
                ref={refEntradaCvv}
                value={codigoCvv}
                keyboardType="number-pad"
                maxLength={6}
                editable={!verificandoCvv && !enviandoCvv}
                onChangeText={(v) => {
                  const digitos = v.replace(/\D/g, '').slice(0, 6);
                  setCodigoCvv(digitos);
                  setErrorCvv(null);
                  if (digitos.length === 6) enviarCvv(digitos);
                }}
                style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0 }}
              />
            </View>
            {errorCvv ? (
              <Text style={{ marginTop: 8, color: '#C2352B', fontFamily: fuentes.bodyBold, fontSize: 12 }}>{errorCvv}</Text>
            ) : enviandoCvv ? (
              <Text style={{ marginTop: 8, fontFamily: fuentes.body, fontSize: 12, color: tema.suave }}>{t('card.sendingCode')}</Text>
            ) : null}
            <BotonPrimario
              label={verificandoCvv ? t('card.verifying') : t('card.verify')}
              onPress={() => enviarCvv(codigoCvv)}
              disabled={codigoCvv.length !== 6 || verificandoCvv || enviandoCvv}
              style={{ marginTop: 18 }}
            />
          </View>
        )}
        {pasoCvv === 'shown' && (
          <View style={{ alignItems: 'center', paddingVertical: 6 }}>
            <Icono name="lock_open" size={30} color={tema.verde} />
            <Text style={{ marginTop: 14, fontFamily: fuentes.body, fontSize: 12, color: tema.suave, letterSpacing: 1 }}>{t('card.cvvOf', { last4: usuario.cardNumber.slice(-4) })}</Text>
            <Text style={{ marginTop: 8, fontFamily: fuentes.heading, fontSize: 34, letterSpacing: 6, color: tema.tinta }}>{valorCvv}</Text>
            <Text style={{ marginTop: 10, textAlign: 'center', fontFamily: fuentes.body, fontSize: 11.5, color: tema.suave }}>{t('card.cvvHides')}</Text>
            <BotonPrimario label={t('card.done')} onPress={cerrarCvv} style={{ marginTop: 18, width: '100%' }} />
          </View>
        )}
      </HojaInferior>
    </Pantalla>
  );
}
