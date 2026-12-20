import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Item, aplicar, useDatosGuardados } from './src/estado';
import { Tipo, analizar, leerLista } from './src/parser';
import { useDictado } from './src/voz';

const C = {
  fondo: '#F4F5F7',
  tarjeta: '#FFFFFF',
  texto: '#111827',
  suave: '#6B7280',
  borde: '#E5E7EB',
  azul: '#2563EB',
  falta: '#DC2626',
  faltaFondo: '#FEE2E2',
  sobra: '#16A34A',
  sobraFondo: '#DCFCE7',
  nuevo: '#FEF3C7',
};

export default function App() {
  return (
    <SafeAreaProvider>
      <Pantalla />
    </SafeAreaProvider>
  );
}

function Pantalla() {
  const { datos, setDatos, listo } = useDatosGuardados();
  const [modo, setModo] = useState<Tipo>('falta');
  const [ordenAZ, setOrdenAZ] = useState(false);
  const [resaltados, setResaltados] = useState<string[]>([]);
  const [aviso, setAviso] = useState<{ texto: string; antes: Item[] } | null>(null);
  const [verLista, setVerLista] = useState(false);
  const [verEscribir, setVerEscribir] = useState(false);
  const listaRef = useRef<FlatList<Item>>(null);

  // Nombres que se usan para reconocer: la lista + los que ya se dictaron.
  const conocidos = useMemo(
    () => [...datos.catalogo, ...datos.items.map((i) => i.nombre)],
    [datos.catalogo, datos.items],
  );

  const procesar = (texto: string) => {
    const detectados = analizar(texto, conocidos);
    if (!detectados.length) {
      setAviso({ texto: `No encontré nombres en: “${texto}”`, antes: datos.items });
      return;
    }
    const antes = datos.items;
    const { lista, tocados } = aplicar(antes, detectados, modo);
    setDatos((d) => ({ ...d, items: lista }));
    setResaltados(tocados);
    const tipos = new Set(detectados.map((d) => d.tipo ?? modo));
    if (tipos.size === 1) setModo([...tipos][0]);
    setAviso({
      texto: detectados
        .map((d) => (d.cantidad === null ? d.nombre : `${d.nombre} ${d.cantidad}`))
        .join(' · '),
      antes,
    });
  };

  const dictado = useDictado({ pistas: conocidos, alTerminar: procesar });

  // Quitar resaltado y aviso después de unos segundos.
  useEffect(() => {
    if (!resaltados.length) return;
    const t = setTimeout(() => setResaltados([]), 5000);
    return () => clearTimeout(t);
  }, [resaltados]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 8000);
    return () => clearTimeout(t);
  }, [aviso]);

  const visibles = useMemo(() => {
    const l = datos.items.filter((i) => i.tipo === modo);
    return ordenAZ ? [...l].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : l;
  }, [datos.items, modo, ordenAZ]);

  // Llevar la vista al primer nombre que se acaba de dictar.
  useEffect(() => {
    if (!resaltados.length) return;
    const idx = visibles.findIndex((i) => resaltados.includes(i.id));
    if (idx >= 0) {
      setTimeout(() => listaRef.current?.scrollToIndex({ index: idx, viewPosition: 0.3, animated: true }), 150);
    }
  }, [resaltados]); // eslint-disable-line react-hooks/exhaustive-deps

  const totales = useMemo(() => {
    const suma = (t: Tipo) =>
      datos.items.filter((i) => i.tipo === t).reduce((s, i) => s + (i.cantidad ?? 0), 0);
    const nombres = (t: Tipo) => datos.items.filter((i) => i.tipo === t).length;
    return {
      falta: { piezas: suma('falta'), nombres: nombres('falta') },
      sobra: { piezas: suma('sobra'), nombres: nombres('sobra') },
    };
  }, [datos.items]);

  const cambiarItem = (id: string, cambio: Partial<Item>) =>
    setDatos((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...cambio } : i)) }));

  const opcionesItem = (item: Item) => {
    const otro: Tipo = item.tipo === 'falta' ? 'sobra' : 'falta';
    Alert.alert(item.nombre, undefined, [
      { text: `Mover a ${otro === 'falta' ? 'Faltan' : 'Sobran'}`, onPress: () => cambiarItem(item.id, { tipo: otro }) },
      {
        text: 'Borrar',
        style: 'destructive',
        onPress: () => setDatos((d) => ({ ...d, items: d.items.filter((i) => i.id !== item.id) })),
      },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const compartir = () => {
    const fecha = new Date().toLocaleDateString('es-MX');
    const bloque = (t: Tipo, titulo: string) => {
      const l = datos.items
        .filter((i) => i.tipo === t)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      if (!l.length) return '';
      return `${titulo} (${totales[t].piezas})\n${l.map((i) => `${i.nombre} ${i.cantidad ?? '—'}`).join('\n')}\n`;
    };
    const texto = [`Llaveros ${fecha}`, bloque('falta', 'FALTAN'), bloque('sobra', 'SOBRAN')]
      .filter(Boolean)
      .join('\n\n');
    Share.share({ message: texto });
  };

  const nuevoConteo = () =>
    Alert.alert('¿Empezar conteo nuevo?', 'Se borran las cantidades. La lista de nombres se queda.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Empezar nuevo', style: 'destructive', onPress: () => setDatos((d) => ({ ...d, items: [] })) },
    ]);

  if (!listo) {
    return (
      <View style={[s.raiz, { justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color={C.azul} />
      </View>
    );
  }

  return (
    <SafeAreaView style={s.raiz} edges={['top', 'bottom']}>
      <StatusBar style="dark" />

      {/* Encabezado */}
      <View style={s.encabezado}>
        <Text style={s.titulo}>Llaveros</Text>
        <View style={s.filaBotones}>
          <BotonChico texto={`Lista (${datos.catalogo.length})`} onPress={() => setVerLista(true)} />
          <BotonChico texto="Enviar" onPress={compartir} />
          <BotonChico texto="Nuevo" onPress={nuevoConteo} />
        </View>
      </View>

      {/* Faltan / Sobran */}
      <View style={s.pestanas}>
        {(['falta', 'sobra'] as Tipo[]).map((t) => {
          const activo = modo === t;
          const color = t === 'falta' ? C.falta : C.sobra;
          return (
            <Pressable
              key={t}
              onPress={() => setModo(t)}
              style={[s.pestana, activo && { backgroundColor: color, borderColor: color }]}
            >
              <Text style={[s.pestanaTexto, activo && { color: '#fff' }]}>
                {t === 'falta' ? 'Faltan' : 'Sobran'}
              </Text>
              <Text style={[s.pestanaSub, activo && { color: '#fff' }]}>
                {totales[t].nombres} nombres · {totales[t].piezas} pzs
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Lista */}
      <FlatList
        ref={listaRef}
        data={visibles}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: 12, paddingBottom: 24, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        onScrollToIndexFailed={() => listaRef.current?.scrollToEnd()}
        ListEmptyComponent={<Vacio modo={modo} hayCatalogo={datos.catalogo.length > 0} />}
        renderItem={({ item }) => (
          <Fila
            item={item}
            resaltado={resaltados.includes(item.id)}
            onCantidad={(n) => cambiarItem(item.id, { cantidad: n })}
            onOpciones={() => opcionesItem(item)}
          />
        )}
      />

      {/* Lo que se va escuchando */}
      {(dictado.escuchando || dictado.error) && (
        <View style={s.escuchando}>
          {dictado.error ? (
            <Text style={[s.escuchandoTexto, { color: C.falta }]} onPress={dictado.limpiarError}>
              {dictado.error}
            </Text>
          ) : (
            <>
              <Text style={s.escuchandoTitulo}>
                Escuchando… di nombre y cantidad ({modo === 'falta' ? 'Faltan' : 'Sobran'})
              </Text>
              <Text style={s.escuchandoTexto}>{dictado.texto || 'Ej. “Francisco 3, Pablo 4, Ramírez 8”'}</Text>
            </>
          )}
        </View>
      )}

      {/* Aviso de lo que se agregó */}
      {aviso && !dictado.escuchando && (
        <View style={s.aviso}>
          <Text style={s.avisoTexto} numberOfLines={3}>
            {aviso.texto}
          </Text>
          <Pressable
            hitSlop={10}
            onPress={() => {
              setDatos((d) => ({ ...d, items: aviso.antes }));
              setAviso(null);
              setResaltados([]);
            }}
          >
            <Text style={s.avisoBoton}>DESHACER</Text>
          </Pressable>
        </View>
      )}

      {/* Barra inferior */}
      <View style={s.barra}>
        <Pressable style={s.botonLado} onPress={() => setVerEscribir(true)}>
          <Text style={s.botonLadoIcono}>⌨</Text>
          <Text style={s.botonLadoTexto}>Escribir</Text>
        </Pressable>

        <BotonMicrofono
          escuchando={dictado.escuchando}
          onPress={() => {
            if (!dictado.disponible) {
              Alert.alert(
                'Micrófono no disponible aquí',
                'En esta versión de la app no se puede usar el dictado directo. Usa “Escribir” y el micrófono de tu teclado.',
              );
              setVerEscribir(true);
              return;
            }
            dictado.escuchando ? dictado.detener() : dictado.iniciar();
          }}
        />

        <Pressable style={s.botonLado} onPress={() => setOrdenAZ((v) => !v)}>
          <Text style={s.botonLadoIcono}>⇅</Text>
          <Text style={s.botonLadoTexto}>{ordenAZ ? 'Como dicté' : 'Ordenar A-Z'}</Text>
        </Pressable>
      </View>

      <ModalLista
        visible={verLista}
        catalogo={datos.catalogo}
        onCerrar={() => setVerLista(false)}
        onGuardar={(catalogo) => {
          setDatos((d) => ({ ...d, catalogo }));
          setVerLista(false);
        }}
      />
      <ModalEscribir
        visible={verEscribir}
        modo={modo}
        onCerrar={() => setVerEscribir(false)}
        onAgregar={(t) => {
          setVerEscribir(false);
          procesar(t);
        }}
      />
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------

function Fila({
  item,
  resaltado,
  onCantidad,
  onOpciones,
}: {
  item: Item;
  resaltado: boolean;
  onCantidad: (n: number | null) => void;
  onOpciones: () => void;
}) {
  const [texto, setTexto] = useState(item.cantidad === null ? '' : String(item.cantidad));
  useEffect(() => setTexto(item.cantidad === null ? '' : String(item.cantidad)), [item.cantidad]);
  const color = item.tipo === 'falta' ? C.falta : C.sobra;
  const n = item.cantidad ?? 0;

  return (
    <Pressable
      onLongPress={onOpciones}
      style={[s.fila, { borderLeftColor: color }, resaltado && { backgroundColor: C.nuevo }]}
    >
      <Pressable style={{ flex: 1 }} onPress={onOpciones} hitSlop={6}>
        <Text style={s.nombre} numberOfLines={2}>
          {item.nombre}
        </Text>
        {item.cantidad === null && <Text style={s.sinCantidad}>Falta poner cantidad</Text>}
      </Pressable>
      <Pressable style={s.mas} onPress={() => onCantidad(Math.max(0, n - 1))} hitSlop={4}>
        <Text style={s.masTexto}>−</Text>
      </Pressable>
      <TextInput
        style={[s.cantidad, item.cantidad === null && { borderColor: color, borderStyle: 'dashed' }]}
        value={texto}
        onChangeText={(t) => {
          const limpio = t.replace(/\D/g, '').slice(0, 4);
          setTexto(limpio);
          onCantidad(limpio === '' ? null : parseInt(limpio, 10));
        }}
        keyboardType="number-pad"
        placeholder="—"
        placeholderTextColor={C.suave}
        selectTextOnFocus
        maxLength={4}
      />
      <Pressable style={s.mas} onPress={() => onCantidad(n + 1)} hitSlop={4}>
        <Text style={s.masTexto}>+</Text>
      </Pressable>
    </Pressable>
  );
}

function BotonMicrofono({ escuchando, onPress }: { escuchando: boolean; onPress: () => void }) {
  const pulso = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!escuchando) {
      pulso.setValue(1);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(pulso, { toValue: 1.15, duration: 600, useNativeDriver: true }),
        Animated.timing(pulso, { toValue: 1, duration: 600, useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [escuchando, pulso]);

  return (
    <Pressable onPress={onPress} accessibilityLabel={escuchando ? 'Terminar de dictar' : 'Dictar nombres'}>
      <Animated.View
        style={[s.mic, { transform: [{ scale: pulso }] }, escuchando && { backgroundColor: C.falta }]}
      >
        {escuchando ? <View style={s.micParar} /> : <IconoMic />}
      </Animated.View>
      <Text style={s.micTexto}>{escuchando ? 'Terminar' : 'Dictar'}</Text>
    </Pressable>
  );
}

/** Micrófono dibujado con Views para no depender de una librería de íconos. */
function IconoMic() {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 16, height: 26, borderRadius: 8, backgroundColor: '#fff' }} />
      <View
        style={{
          width: 26,
          height: 14,
          marginTop: -8,
          borderBottomLeftRadius: 13,
          borderBottomRightRadius: 13,
          borderWidth: 3,
          borderTopWidth: 0,
          borderColor: '#fff',
        }}
      />
      <View style={{ width: 3, height: 6, backgroundColor: '#fff' }} />
    </View>
  );
}

function BotonChico({ texto, onPress }: { texto: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [s.chico, pressed && { opacity: 0.6 }]}>
      <Text style={s.chicoTexto}>{texto}</Text>
    </Pressable>
  );
}

function Vacio({ modo, hayCatalogo }: { modo: Tipo; hayCatalogo: boolean }) {
  return (
    <View style={s.vacio}>
      <Text style={s.vacioTitulo}>
        {modo === 'falta' ? 'Aún no hay faltantes' : 'Aún no hay sobrantes'}
      </Text>
      <Text style={s.vacioTexto}>
        Presiona <Text style={{ fontWeight: '700' }}>Dictar</Text> y di los nombres con su cantidad:
      </Text>
      <Text style={s.vacioEjemplo}>“Francisco 3, Pablo 4, Ramírez 8”</Text>
      <Text style={s.vacioTexto}>
        También puedes decir “faltan …” o “sobran …” para cambiar de lista mientras hablas.
      </Text>
      {!hayCatalogo && (
        <Text style={[s.vacioTexto, { marginTop: 16, color: C.azul }]}>
          Consejo: pega primero tu lista de nombres en “Lista” para que reconozca mejor la ortografía.
        </Text>
      )}
    </View>
  );
}

function ModalLista({
  visible,
  catalogo,
  onCerrar,
  onGuardar,
}: {
  visible: boolean;
  catalogo: string[];
  onCerrar: () => void;
  onGuardar: (l: string[]) => void;
}) {
  const [texto, setTexto] = useState('');
  useEffect(() => {
    if (visible) setTexto(catalogo.join('\n'));
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const cuantos = leerLista(texto).length;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaView style={s.raiz} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.modalEncabezado}>
            <Pressable onPress={onCerrar} hitSlop={10}>
              <Text style={s.modalCancelar}>Cancelar</Text>
            </Pressable>
            <Text style={s.modalTitulo}>Lista de nombres</Text>
            <Pressable onPress={() => onGuardar(leerLista(texto))} hitSlop={10}>
              <Text style={s.modalGuardar}>Guardar</Text>
            </Pressable>
          </View>
          <Text style={s.modalAyuda}>
            Pega o escribe los nombres y apellidos que manejas, uno por renglón (o separados por coma). Así la
            app los escribe bien aunque se escuchen diferente. {cuantos} nombres.
          </Text>
          <TextInput
            style={s.areaTexto}
            value={texto}
            onChangeText={setTexto}
            multiline
            autoCapitalize="words"
            autoCorrect={false}
            placeholder={'Mauricio\nPablo\nJuan Carlos\nFrancisco\nRamírez\n…'}
            placeholderTextColor={C.suave}
            textAlignVertical="top"
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function ModalEscribir({
  visible,
  modo,
  onCerrar,
  onAgregar,
}: {
  visible: boolean;
  modo: Tipo;
  onCerrar: () => void;
  onAgregar: (t: string) => void;
}) {
  const [texto, setTexto] = useState('');
  useEffect(() => {
    if (visible) setTexto('');
  }, [visible]);

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onCerrar}>
      <KeyboardAvoidingView
        style={s.fondoOscuro}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={{ flex: 1 }} onPress={onCerrar} />
        <View style={s.hoja}>
          <Text style={s.hojaTitulo}>Escribir nombres ({modo === 'falta' ? 'Faltan' : 'Sobran'})</Text>
          <Text style={[s.modalAyuda, { paddingHorizontal: 0 }]}>
            Escribe o usa el micrófono del teclado: “Pablo 4, Juan 2, Ramírez 8”.
          </Text>
          <TextInput
            style={[s.areaTexto, { minHeight: 90, flex: 0, marginHorizontal: 0 }]}
            value={texto}
            onChangeText={setTexto}
            multiline
            autoFocus
            autoCapitalize="words"
            placeholder="Francisco 3, Pablo 4…"
            placeholderTextColor={C.suave}
            textAlignVertical="top"
          />
          <Pressable
            style={[s.botonGrande, !texto.trim() && { opacity: 0.4 }]}
            disabled={!texto.trim()}
            onPress={() => onAgregar(texto)}
          >
            <Text style={s.botonGrandeTexto}>Agregar a la lista</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ---------------------------------------------------------------------------

const s = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: C.fondo },
  encabezado: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titulo: { fontSize: 24, fontWeight: '800', color: C.texto },
  filaBotones: { flexDirection: 'row', gap: 6, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  chico: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: C.tarjeta,
    borderWidth: 1,
    borderColor: C.borde,
  },
  chicoTexto: { fontSize: 14, fontWeight: '600', color: C.azul },

  pestanas: { flexDirection: 'row', gap: 10, paddingHorizontal: 12 },
  pestana: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: C.borde,
    backgroundColor: C.tarjeta,
    alignItems: 'center',
  },
  pestanaTexto: { fontSize: 18, fontWeight: '800', color: C.texto },
  pestanaSub: { fontSize: 12, color: C.suave, marginTop: 2 },

  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.tarjeta,
    borderRadius: 12,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 8,
    marginBottom: 8,
    borderLeftWidth: 5,
    gap: 6,
  },
  nombre: { fontSize: 20, fontWeight: '700', color: C.texto },
  sinCantidad: { fontSize: 12, color: C.suave, marginTop: 2 },
  mas: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.fondo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  masTexto: { fontSize: 26, fontWeight: '600', color: C.texto, lineHeight: 30 },
  cantidad: {
    width: 62,
    height: 48,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: C.borde,
    textAlign: 'center',
    fontSize: 24,
    fontWeight: '800',
    color: C.texto,
    padding: 0,
  },

  vacio: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 40 },
  vacioTitulo: { fontSize: 20, fontWeight: '700', color: C.texto, marginBottom: 10 },
  vacioTexto: { fontSize: 15, color: C.suave, textAlign: 'center', lineHeight: 21 },
  vacioEjemplo: { fontSize: 18, fontWeight: '600', color: C.texto, marginVertical: 12, textAlign: 'center' },

  escuchando: {
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: C.tarjeta,
    borderWidth: 2,
    borderColor: C.azul,
  },
  escuchandoTitulo: { fontSize: 13, color: C.azul, fontWeight: '700', marginBottom: 4 },
  escuchandoTexto: { fontSize: 20, color: C.texto, fontWeight: '600' },

  aviso: {
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#1F2937',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avisoTexto: { flex: 1, color: '#fff', fontSize: 15 },
  avisoBoton: { color: '#93C5FD', fontWeight: '800', fontSize: 14 },

  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: C.tarjeta,
    borderTopWidth: 1,
    borderTopColor: C.borde,
  },
  botonLado: { alignItems: 'center', width: 80, paddingVertical: 6 },
  botonLadoIcono: { fontSize: 24, color: C.texto },
  botonLadoTexto: { fontSize: 13, color: C.suave, marginTop: 2 },
  mic: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: C.azul,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  micParar: { width: 26, height: 26, borderRadius: 5, backgroundColor: '#fff' },
  micTexto: { textAlign: 'center', fontSize: 13, fontWeight: '700', color: C.texto, marginTop: 4 },

  modalEncabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  modalTitulo: { fontSize: 18, fontWeight: '800', color: C.texto },
  modalCancelar: { fontSize: 16, color: C.suave },
  modalGuardar: { fontSize: 16, color: C.azul, fontWeight: '800' },
  modalAyuda: { fontSize: 14, color: C.suave, paddingHorizontal: 16, marginBottom: 10, lineHeight: 20 },
  areaTexto: {
    flex: 1,
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 14,
    borderRadius: 12,
    backgroundColor: C.tarjeta,
    borderWidth: 1,
    borderColor: C.borde,
    fontSize: 18,
    color: C.texto,
  },
  fondoOscuro: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  hoja: {
    backgroundColor: C.fondo,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    paddingBottom: 28,
  },
  hojaTitulo: { fontSize: 18, fontWeight: '800', color: C.texto, marginBottom: 6 },
  botonGrande: {
    marginTop: 12,
    backgroundColor: C.azul,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
  },
  botonGrandeTexto: { color: '#fff', fontSize: 18, fontWeight: '800' },
});
