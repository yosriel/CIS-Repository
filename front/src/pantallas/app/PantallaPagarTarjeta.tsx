import React, { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Pantalla from '../../componentes/Pantalla';
import { TituloPantalla } from '../../componentes/Primitivas';
import { BotonFantasma, BotonDorado, BotonPrimario } from '../../componentes/Botones';
import Icono from '../../componentes/Icono';
import { usarTema } from '../../tema/ContextoTema';
import { fuentes } from '../../tema/estilos';
import { dinero } from '../../libreria/formato';
import { usarEstadoApp } from '../../estado/ContextoEstadoApp';
import { usarIdioma } from '../../i18n/ContextoIdioma';
import { usarAutorizacionPago } from '../../estado/usarAutorizacionPago';
import { usarBarraNavegacion } from '../../navegacion/ContextoBarra';
import { ListaParametrosRaiz } from '../../navegacion/tipos';
import ComprobantePago from '../../componentes/ComprobantePago';
import { fechaHoraComprobante } from '../../libreria/formato';

export default function PantallaPagarTarjeta() {
  const nav = useNavigation<NativeStackNavigationProp<ListaParametrosRaiz>>();
  const { tema } = usarTema();
  const { t, language } = usarIdioma();
  const { usuario, deudaTarjeta, pagoMinimo, lineaCredito, fechaCorte, pagarTarjeta, cargarDeudaDemo, deudaDemoDisponible, deudaEsDemo } = usarEstadoApp();
  const { solicitar: autorizarPago, dialogo: dialogoAutorizacion } = usarAutorizacionPago();
  const mostrarBarra = usarBarraNavegacion();
  const [plan, setPlan] = useState<'full' | 'min' | 'partial'>('full');
  const [pago, setPago] = useState<{ monto: number; saldo: number; receipt?: { transactionId: string; createdAt: string } } | null>(null);
  const [pagando, setPagando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  React.useEffect(() => {
    mostrarBarra(!pago);
    return () => mostrarBarra(true);
  }, [mostrarBarra, pago]);

  const pctLinea = lineaCredito > 0 ? Math.min(100, Math.round((deudaTarjeta / lineaCredito) * 100)) : 0;
  const cuota = Math.min(deudaTarjeta, Math.max(0.01, Math.round(deudaTarjeta * 100 / 3) / 100));
  const planes = [
    { id: 'full' as const, label: t('payCard.planFull'), note: t('payCard.planFullNote'), amt: deudaTarjeta, icon: 'check_circle' },
    { id: 'partial' as const, label: t('payCard.partial'), note: t('payCard.partialNote'), amt: cuota, icon: 'donut_small' },
    { id: 'min' as const, label: t('payCard.planMin'), note: t('payCard.planMinNote'), amt: pagoMinimo, icon: 'trending_down' },
  ];

  const enviar = async () => {
    if (pagando || deudaTarjeta <= 0) return;
    const monto = planes.find((opcion) => opcion.id === plan)!.amt;
    await autorizarPago(async () => {
      setPagando(true);
      setError(null);
      const resultado = await pagarTarjeta(monto);
      setPagando(false);
      if (!resultado.ok) {
        setError(resultado.message);
        return;
      }
      setPago({ monto, saldo: resultado.saldo, receipt: resultado.receipt });
    });
  };

  const cargarDemostracion = async () => {
    if (pagando || !deudaDemoDisponible) return;
    setPagando(true);
    setError(null);
    const resultado = await cargarDeudaDemo();
    setPagando(false);
    if (!resultado.ok) setError(resultado.message);
  };

  if (pago) {
    const mensaje = t('payment.cardMessage', { balance: dinero(pago.saldo) });
    const compartir = () => Share.share({ message: `${t('payCard.paid')} · ${dinero(pago.monto)}\n${mensaje}${pago.receipt ? `\n${t('payment.reference')}: NV-${pago.receipt.transactionId.toUpperCase()}` : ''}` }).catch(() => {});
    return (
      <Pantalla bg={tema.fondo}>
        <View style={{ paddingTop: 10, paddingBottom: 18 }}>
          <ComprobantePago
            status={t('payment.completed')}
            headline={t('payCard.paid')}
            entity={`${t('payCard.title')} ···${usuario.cardNumber.slice(-4)}`}
            amount={dinero(pago.monto)}
            subtitle={mensaje}
            typeLabel={t('payment.cardType')}
            icon="credit_card"
            details={[
              { label: t('payment.method'), value: `${t('payment.novaAccount')} ···${usuario.accountNumber.slice(-4)}` },
              ...(pago.receipt?.createdAt ? [{ label: t('payment.dateTime'), value: fechaHoraComprobante(pago.receipt.createdAt, language) }] : []),
              ...(pago.receipt?.transactionId ? [{ label: t('payment.reference'), value: `NV-${pago.receipt.transactionId.toUpperCase()}`, monospaced: true }] : []),
            ]}
          />
          <BotonFantasma label={t('payment.shareReceipt')} icon="share" onPress={compartir} style={{ marginTop: 16, width: '100%', height: 50 }} />
          <BotonPrimario label={t('services.backHome')} onPress={() => nav.navigate('Main' as never)} style={{ marginTop: 10, width: '100%', height: 50 }} />
        </View>
      </Pantalla>
    );
  }

  return (
    <Pantalla bg={tema.fondo}>
      <TituloPantalla eyebrow={`Visa Infinite ···${usuario.cardNumber.slice(-4)}`} title={t('payCard.title')} showLanguageSwitch />

      <LinearGradient colors={['#0E2C4E', '#061626']} style={{ marginTop: 18, borderRadius: 24, padding: 22 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <Text style={{ fontFamily: fuentes.body, fontSize: 10.5, color: 'rgba(217,190,122,.9)', letterSpacing: 1.4, textTransform: 'uppercase' }}>{t(deudaEsDemo ? 'payCard.demoDebt' : 'payCard.periodDebt')}</Text>
            <Text style={{ marginTop: 7, fontFamily: fuentes.heading, fontSize: 34, letterSpacing: -1.3, color: '#fff' }}>{dinero(deudaTarjeta)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: fuentes.body, fontSize: 10.5, color: 'rgba(255,255,255,.5)' }}>{t('payCard.minimumPayment')}</Text>
            <Text style={{ marginTop: 6, fontFamily: fuentes.headingBold, fontSize: 15, color: '#fff' }}>{dinero(pagoMinimo)}</Text>
          </View>
        </View>
        <View style={{ marginTop: 18, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.12)', overflow: 'hidden' }}>
          <LinearGradient colors={['#B98B33', '#E7CE92']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: `${pctLinea}%`, height: 6, borderRadius: 3 }} />
        </View>
        <View style={{ marginTop: 9, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontFamily: fuentes.body, fontSize: 11, color: 'rgba(255,255,255,.6)' }}>{t('payCard.percentOfLine', { pct: pctLinea, line: dinero(lineaCredito) })}</Text>
          <Text style={{ fontFamily: fuentes.body, fontSize: 11, color: 'rgba(255,255,255,.6)' }}>{t('payCard.dueDate', { date: fechaCorte })}</Text>
        </View>
      </LinearGradient>

      {deudaTarjeta > 0 ? <>
      <Text style={{ marginTop: 20, fontFamily: fuentes.body, fontSize: 10, color: tema.suave, letterSpacing: 1.6, textTransform: 'uppercase' }}>{t('payCard.howToPay')}</Text>
      <View style={{ marginTop: 12, gap: 10 }}>
        {planes.map((opcion) => {
          const activo = plan === opcion.id;
          return (
            <Pressable
              key={opcion.id}
              disabled={pagando}
              onPress={() => setPlan(opcion.id)}
              style={{ borderRadius: 18, borderWidth: 1.5, borderColor: activo ? tema.dorado : tema.linea, backgroundColor: activo ? tema.fondoSel : tema.superficie, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 13 }}
            >
              <Icono name={opcion.icon} size={21} color={activo ? tema.dorado : tema.suave} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fuentes.bodyBold, fontSize: 13.5, color: tema.tinta }}>{opcion.label}</Text>
                <Text style={{ marginTop: 2, fontFamily: fuentes.body, fontSize: 11, color: tema.suave }}>{opcion.note}</Text>
              </View>
              <Text style={{ fontFamily: fuentes.headingBold, fontSize: 15, color: tema.tinta }}>{dinero(opcion.amt)}</Text>
            </Pressable>
          );
        })}
      </View>

      <BotonDorado label={pagando ? t('payCard.paying') : t('payCard.confirmPayment')} disabled={pagando} onPress={enviar} style={{ marginTop: 20 }} />
      </> : (
        <View style={{ marginTop: 20, gap: 10 }}>
          <Text style={{ color: tema.medio }}>{t('payCard.noDebt')}</Text>
          {deudaDemoDisponible && (
            <BotonFantasma label={t('payCard.loadDemo')} disabled={pagando} onPress={cargarDemostracion} />
          )}
        </View>
      )}

      {error ? (
        <Text style={{ marginTop: 12, color: '#C2352B', fontFamily: fuentes.bodyBold, fontSize: 12 }}>{error}</Text>
      ) : null}
      {dialogoAutorizacion}
    </Pantalla>
  );
}
