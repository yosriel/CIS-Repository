import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import QRCode from 'react-native-qrcode-svg';
import Pantalla from '../../componentes/Pantalla';
import CampoTexto from '../../componentes/CampoTexto';
import { TituloPantalla } from '../../componentes/Primitivas';
import { BotonFantasma, BotonPeligroContorno, BotonPrimario } from '../../componentes/Botones';
import { usarTema } from '../../tema/ContextoTema';
import { fuentes } from '../../tema/estilos';
import { mmss } from '../../libreria/formato';
import { usarEstadoApp } from '../../estado/ContextoEstadoApp';
import { usarIdioma } from '../../i18n/ContextoIdioma';

const PREDEFINIDOS = [100, 200, 400, 700];
const RADIO = 46;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;

export default function PantallaRetiro() {
  const { tema } = usarTema();
  const { t } = usarIdioma();
  const { retiro, retiroRestante, retiroExpirado, tarjetaBloqueada, solicitarOtpRetiro, generarRetiro, cancelarRetiro, otpRestante } = usarEstadoApp();
  const [monto, setMonto] = useState(200);
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const porcentaje = retiro ? Math.min(1, retiroRestante / (20 * 60)) : 0;

  const cambiarEstado = async (accion: () => Promise<{ ok: true } | { ok: false; message: string }>, siguiente: boolean) => {
    if (ocupado) return;
    setOcupado(true);
    setError(null);
    try {
      const resultado = await accion();
      if (!resultado.ok) {
        setError(resultado.message);
        return;
      }
      setCodigo('');
      setConfirmando(siguiente);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Pantalla bg={tema.fondo}>
      <TituloPantalla title={t('withdraw.title')} showLanguageSwitch />

      {retiro && !retiroExpirado ? null : tarjetaBloqueada && (
        <Text accessibilityRole="alert" style={{ marginTop: 8, color: tema.rojo }}>{t('card.actionsBlocked')}</Text>
      )}
      {!retiro && confirmando ? (
        <View style={{ marginTop: 18, gap: 10 }}>
          <Text style={{ color: tema.medio }}>{t('withdraw.otpInstructions', { amount: monto.toFixed(2) })}</Text>
          <CampoTexto
            label={t('withdraw.otpLabel')}
            keyboardType="number-pad"
            maxLength={6}
            editable={!ocupado && !tarjetaBloqueada}
            value={codigo}
            onChangeText={(valor) => setCodigo(valor.replace(/\D/g, '').slice(0, 6))}
          />
          <BotonPrimario
            label={ocupado ? t('withdraw.generating') : t('withdraw.generateKey')}
            disabled={ocupado || tarjetaBloqueada || codigo.length !== 6}
            onPress={() => cambiarEstado(() => generarRetiro(monto, codigo), false)}
          />
          <BotonFantasma
            label={otpRestante ? `${t('transfer.resendIn')}${mmss(otpRestante)}` : t('transfer.resendCode')}
            disabled={ocupado || tarjetaBloqueada || otpRestante > 0}
            onPress={() => cambiarEstado(() => solicitarOtpRetiro(monto), true)}
          />
          <BotonFantasma label={t('withdraw.changeAmount')} disabled={ocupado} onPress={() => {
            setCodigo('');
            setError(null);
            setConfirmando(false);
          }} />
        </View>
      ) : !retiro ? (
        <View>
          <Text style={{ marginTop: 5, fontFamily: fuentes.body, fontSize: 12.5, color: tema.medio }}>
            {t('withdraw.subtitle')}
          </Text>
          <View style={{ marginTop: 20, borderRadius: 20, backgroundColor: tema.superficie, borderWidth: 1, borderColor: tema.linea, padding: 22 }}>
            <Text style={{ fontFamily: fuentes.headingBold, fontSize: 13.5, color: tema.tinta }}>{t('withdraw.amountToWithdraw')}</Text>
            <View style={{ marginTop: 12, height: 74, borderRadius: 16, borderWidth: 1.5, borderColor: tema.dorado, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 9 }}>
              <Text style={{ fontFamily: fuentes.bodyBold, fontSize: 17, color: tema.suave }}>S/</Text>
              <Text style={{ fontFamily: fuentes.heading, fontSize: 30, letterSpacing: -1, color: tema.tinta }}>{monto.toFixed(2)}</Text>
            </View>
            <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
              {PREDEFINIDOS.map((valor) => (
                <Pressable
                  key={valor}
                  disabled={ocupado}
                  onPress={() => setMonto(valor)}
                  style={{ width: '47%', height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: monto === valor ? tema.fondoSel : tema.fondo, borderWidth: monto === valor ? 1.5 : 0, borderColor: tema.dorado }}
                >
                  <Text style={{ fontFamily: fuentes.bodyBold, fontSize: 13.5, color: tema.tinta }}>S/ {valor}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ marginTop: 16, fontFamily: fuentes.body, fontSize: 11.5, lineHeight: 16, color: tema.suave }}>
              {t('withdraw.rules')}
            </Text>
          </View>
          <BotonPrimario
            label={ocupado ? t('card.sendingCode') : t('withdraw.sendOtp')}
            icon="key"
            disabled={ocupado || tarjetaBloqueada}
            onPress={() => cambiarEstado(() => solicitarOtpRetiro(monto), true)}
            style={{ marginTop: 18 }}
          />
        </View>
      ) : (
        <View style={{ marginTop: 18, borderRadius: 24, backgroundColor: tema.superficie, borderWidth: 1, borderColor: tema.linea, padding: 26, alignItems: 'center' }}>
          <Text style={{ fontFamily: fuentes.bodyBold, fontSize: 11.5, color: tema.medio, textTransform: 'uppercase', letterSpacing: 1 }}>{t('withdraw.withdrawKey')}</Text>
          <Text style={{ marginTop: 12, fontFamily: fuentes.heading, fontSize: 36, letterSpacing: 5, color: retiroExpirado ? tema.suave : tema.tinta }}>{retiro.code}</Text>

          <View style={{ marginTop: 22, padding: 12, backgroundColor: '#fff', borderRadius: 18, opacity: retiroExpirado ? 0.35 : 1 }}>
            <QRCode value={retiro.qr} size={114} color="#0F1A26" backgroundColor="#fff" />
          </View>

          <View style={{ marginTop: 22, width: 110, height: 110, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={110} height={110} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
              <Circle cx={55} cy={55} r={RADIO} stroke={tema.linea} strokeWidth={8} fill="none" />
              <Circle
                cx={55}
                cy={55}
                r={RADIO}
                stroke={retiroExpirado ? tema.suave : '#C9A227'}
                strokeWidth={8}
                fill="none"
                strokeDasharray={`${CIRCUNFERENCIA}, ${CIRCUNFERENCIA}`}
                strokeDashoffset={CIRCUNFERENCIA * (1 - porcentaje)}
                strokeLinecap="round"
              />
            </Svg>
            <Text style={{ fontFamily: fuentes.heading, fontSize: 19, color: tema.tinta }}>{mmss(retiroRestante)}</Text>
            <Text style={{ marginTop: 2, fontFamily: fuentes.body, fontSize: 10, color: tema.suave }}>{t('withdraw.remaining')}</Text>
          </View>

          <Text style={{ marginTop: 18, fontFamily: fuentes.headingBold, fontSize: 14, color: tema.tinta }}>
            {retiroExpirado ? t('withdraw.keyExpired') : t('withdraw.presentKey')}
          </Text>
          <Text style={{ marginTop: 6, textAlign: 'center', fontFamily: fuentes.body, fontSize: 12.5, lineHeight: 18, color: tema.suave }}>
            {retiroExpirado ? t('withdraw.generateNewToContinue') : t('withdraw.withdrawWithoutCard', { amount: retiro.amount.toFixed(2) })}
          </Text>

          {retiroExpirado ? (
            <BotonPrimario label={t('withdraw.generateNewKey')} icon="refresh" disabled={ocupado || tarjetaBloqueada} onPress={() => cambiarEstado(cancelarRetiro, false)} style={{ marginTop: 20, width: '100%' }} />
          ) : (
            <BotonPeligroContorno label={t('withdraw.cancelKey')} icon="close" disabled={ocupado} onPress={() => cambiarEstado(cancelarRetiro, false)} style={{ marginTop: 20, width: '100%' }} />
          )}
        </View>
      )}
      {error ? <Text accessibilityRole="alert" style={{ marginTop: 10, color: tema.rojo, fontFamily: fuentes.bodyBold, fontSize: 12 }}>{error}</Text> : null}
    </Pantalla>
  );
}
