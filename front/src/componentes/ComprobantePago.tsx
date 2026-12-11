import React from 'react';
import { Text, View } from 'react-native';
import Icono from './Icono';
import { usarTema } from '../tema/ContextoTema';
import { fuentes } from '../tema/estilos';

export type FilaComprobante = {
  label: string;
  value: string;
  monospaced?: boolean;
};

type Props = {
  status: string;
  headline: string;
  entity: string;
  amount: string;
  subtitle: string;
  typeLabel: string;
  icon: string;
  details: FilaComprobante[];
};

export default function ComprobantePago({ status, headline, entity, amount, subtitle, typeLabel, icon, details }: Props) {
  const { tema } = usarTema();

  return (
    <View style={{ width: '100%', gap: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: tema.oscuro ? '#E7CE92' : '#0E2C4E', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontFamily: fuentes.headingBold, fontSize: 16, color: tema.oscuro ? '#0E2C4E' : '#E7CE92' }}>N</Text>
        </View>
        <Text style={{ fontFamily: fuentes.headingBold, fontSize: 14, letterSpacing: -.2, color: tema.oscuro ? '#E7CE92' : '#0E2C4E' }}>NovaBank</Text>
      </View>

      <View style={{ alignItems: 'center', gap: 11, paddingHorizontal: 4 }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: tema.fondoOk, borderWidth: 1, borderColor: '#E7CE92', alignItems: 'center', justifyContent: 'center' }}>
          <Icono name="check_circle" size={34} color={tema.verde} />
        </View>
        <View style={{ borderRadius: 99, backgroundColor: tema.fondoOk, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text accessibilityRole="text" style={{ fontFamily: fuentes.bodyBold, fontSize: 11, color: tema.verde }}>{status}</Text>
        </View>
        <Text style={{ fontFamily: fuentes.heading, fontSize: 22, lineHeight: 29, textAlign: 'center', color: tema.tinta }}>{headline}</Text>
        <Text style={{ fontFamily: fuentes.heading, fontSize: 32, lineHeight: 40, textAlign: 'center', color: tema.oscuro ? '#E7CE92' : '#0E2C4E', fontVariant: ['tabular-nums'] }}>{amount}</Text>
        <Text style={{ maxWidth: 310, fontFamily: fuentes.body, fontSize: 13, lineHeight: 19, textAlign: 'center', color: tema.medio }}>{subtitle}</Text>
      </View>

      <View style={{ width: '100%', borderRadius: 20, backgroundColor: tema.superficie, borderWidth: 1, borderColor: tema.linea, padding: 18, gap: 15, ...tema.sombra }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <View style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 13, backgroundColor: tema.oscuro ? '#E7CE92' : '#0E2C4E', alignItems: 'center', justifyContent: 'center' }}>
            <Icono name={icon} size={21} color={tema.oscuro ? '#0E2C4E' : '#E7CE92'} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
            <Text style={{ fontFamily: fuentes.headingBold, fontSize: 15, color: tema.tinta }}>{entity}</Text>
            <View style={{ alignSelf: 'flex-start', borderRadius: 99, backgroundColor: tema.fondoSel, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Text style={{ fontFamily: fuentes.bodyMed, fontSize: 10.5, color: tema.dorado }}>{typeLabel}</Text>
            </View>
          </View>
        </View>

        <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: tema.linea, paddingTop: 13, gap: 13 }}>
          {details.map((item, index) => (
            <View key={`${item.label}-${index}`} style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
              <Text style={{ flexShrink: 0, fontFamily: fuentes.body, fontSize: 12, lineHeight: 17, color: tema.medio }}>{item.label}</Text>
              <Text selectable style={{ flex: 1, flexShrink: 1, fontFamily: item.monospaced ? fuentes.bodyBold : fuentes.bodyMed, fontSize: item.monospaced ? 11 : 12, lineHeight: 17, textAlign: 'right', color: tema.tinta, fontVariant: item.monospaced ? ['tabular-nums'] : undefined }}>{item.value}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
