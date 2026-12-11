import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ListaParametrosRaiz } from './tipos';
import PestanasApp from './PestanasApp';
import PantallaTransacciones from '../pantallas/app/PantallaTransacciones';
import PantallaQr from '../pantallas/app/PantallaQr';
import PantallaRetiro from '../pantallas/app/PantallaRetiro';
import PantallaTarjeta from '../pantallas/app/PantallaTarjeta';
import PantallaServicios from '../pantallas/app/PantallaServicios';
import PantallaCatalogoServicios from '../pantallas/app/PantallaCatalogoServicios';
import PantallaConsultaServicio from '../pantallas/app/PantallaConsultaServicio';
import PantallaPagarTarjeta from '../pantallas/app/PantallaPagarTarjeta';
import PantallaAsistente from '../pantallas/app/PantallaAsistente';
import PantallaSeguridad from '../pantallas/app/PantallaSeguridad';
import PantallaDispositivos from '../pantallas/app/PantallaDispositivos';
import PantallaLimites from '../pantallas/app/PantallaLimites';
import PantallaEstadoCuenta from '../pantallas/app/PantallaEstadoCuenta';
import PantallaGastos from '../pantallas/app/PantallaGastos';
import { ContextoBarra } from './ContextoBarra';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usarTema } from '../tema/ContextoTema';
import { usarIdioma } from '../i18n/ContextoIdioma';
import Icono from '../componentes/Icono';
import { fuentes } from '../tema/estilos';

const Stack = createNativeStackNavigator<ListaParametrosRaiz>();

export default function PilaRaiz() {
  const [barraVisible, setBarraVisible] = useState(true);
  const nav = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { tema } = usarTema();
  const { t } = usarIdioma();
  const tabs = [
    ['Home', 'home', 'tabs.home'],
    ['Transactions', 'receipt_long', 'tabs.transactions'],
    ['Transfer', 'swap_horiz', 'tabs.transfer'],
    ['Notifications', 'notifications', 'tabs.notifications'],
    ['Profile', 'person', 'tabs.profile'],
  ] as const;
  return (
    <ContextoBarra.Provider value={setBarraVisible}>
    <View style={{ flex: 1, backgroundColor: tema.fondo }}>
    <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: tema.fondo } }}>
      <Stack.Screen name="Main" component={PestanasApp} />
      <Stack.Screen name="Transactions" component={PantallaTransacciones} />
      <Stack.Screen name="Qr" component={PantallaQr} />
      <Stack.Screen name="Withdraw" component={PantallaRetiro} />
      <Stack.Screen name="Card" component={PantallaTarjeta} />
      <Stack.Screen name="Services" component={PantallaServicios} />
      <Stack.Screen name="ServiceCatalog" component={PantallaCatalogoServicios} />
      <Stack.Screen name="ServiceLookup" component={PantallaConsultaServicio} />
      <Stack.Screen name="PayCard" component={PantallaPagarTarjeta} />
      <Stack.Screen name="Concierge" component={PantallaAsistente} />
      <Stack.Screen name="Security" component={PantallaSeguridad} />
      <Stack.Screen name="Devices" component={PantallaDispositivos} />
      <Stack.Screen name="Limits" component={PantallaLimites} />
      <Stack.Screen name="Reports" component={PantallaEstadoCuenta} />
      <Stack.Screen name="Spend" component={PantallaGastos} />
    </Stack.Navigator>
    {barraVisible && (
      <View style={{ flexDirection: 'row', paddingTop: 7, paddingBottom: Math.max(insets.bottom, 6), minHeight: 58 + insets.bottom, backgroundColor: tema.superficie, borderTopColor: tema.linea, borderTopWidth: 1 }}>
        {tabs.map(([screen, icon, label]) => (
          <Pressable key={screen} accessibilityRole="button" accessibilityLabel={t(label)} onPress={() => nav.navigate('Main', { screen })} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
            <Icono name={icon} size={21} color={tema.medio} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fuentes.bodyBold, color: tema.medio, fontSize: 10 }}>{t(label)}</Text>
          </Pressable>
        ))}
      </View>
    )}
    </View>
    </ContextoBarra.Provider>
  );
}
