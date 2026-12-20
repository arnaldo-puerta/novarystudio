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
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Datos, Item, aplicar, cambiarNombre, useDatosGuardados } from './src/estado';
import { leerFoto } from './src/ocr';
import { Detectado, Tipo, analizar, leerLista, limpiarOCR } from './src/parser';
import { NombreMotor, useDictado } from './src/voz';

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
  duda: '#F59E0B',
};

export default function App() {
  return (
    <SafeAreaProvider>
      <Pantalla />
    </SafeAreaProvider>
  );
}

const resumen = (ds: Detectado[]) =>
  ds
    .map((d) => {
      if (d.op === 'borrar') return `borrado ${d.nombre}`;
      if (d.cantidad === null) return d.nombre;
      const signo = d.op === 'sumar' ? '+' : d.op === 'restar' ? '−' : '';
      return `${d.nombre} ${signo}${d.cantidad}`;
    })
    .join(' · ');

function Pantalla() {
  const { datos, setDatos, listo } = useDatosGuardados();
  const [modo, setModo] = useState<Tipo>('falta');
  const [ordenAZ, setOrdenAZ] = useState(false);
  const [resaltados, setResaltados] = useState<string[]>([]);
  const [aviso, setAviso] = useState<{ texto: string; antes: Item[] } | null>(null);
  const [verLista, setVerLista] = useState(false);
  const [verEscribir, setVerEscribir] = useState(false);
  const [verAjustes, setVerAjustes] = useState(false);
  const listaRef = useRef<FlatList<Item>>(null);

  // Nombres que se usan para reconocer: la lista + los que ya se dictaron.
  const conocidos = useMemo(
    () => [...datos.catalogo, ...datos.items.map((i) => i.nombre)],
    [datos.catalogo, datos.items],
  );

  // Cada dictado se vuelve a interpretar completo sobre cómo estaba la lista al
  // empezar: así un nombre dicho al final de un tramo y su número al inicio del
  // siguiente se juntan bien, y DESHACER regresa todo el dictado.
  const sesion = useRef<{ antes: Item[]; modo: Tipo; conocidos: string[] } | null>(null);

  const aplicarTexto = (texto: string, base: Item[], modoBase: Tipo, nombres: string[]) => {
    const detectados = analizar(texto, nombres);
    const { lista, tocados } = aplicar(base, detectados, modoBase);
    setDatos((d) => ({ ...d, items: lista }));
    setResaltados(tocados);
    const tipos = new Set(detectados.filter((d) => d.op !== 'borrar').map((d) => d.tipo ?? modoBase));
    if (tipos.size === 1) setModo([...tipos][0]);
    return detectados;
  };

  const dictado = useDictado({
    motor: datos.motor,
    pistas: conocidos,
    alIniciar: () => {
      sesion.current = { antes: datos.items, modo, conocidos };
      setAviso(null);
    },
    alTexto: (texto, final) => {
      const s = sesion.current;
      if (!s) return;
      const detectados = texto ? aplicarTexto(texto, s.antes, s.modo, s.conocidos) : [];
      if (final) {
        sesion.current = null;
        if (texto) {
          setAviso({
            texto: detectados.length ? resumen(detectados) : `No encontré nombres en: “${texto}”`,
            antes: s.antes,
          });
        }
      }
    },
  });

  const procesarEscrito = (texto: string) => {
    const antes = datos.items;
    const detectados = aplicarTexto(texto, antes, modo, conocidos);
    setAviso({ texto: detectados.length ? resumen(detectados) : `No encontré nombres en: “${texto}”`, antes });
  };

  // Quitar resaltado y aviso después de unos segundos.
  useEffect(() => {
    if (!resaltados.length || dictado.ocupado) return;
    const t = setTimeout(() => setResaltados([]), 6000);
    return () => clearTimeout(t);
  }, [resaltados, dictado.ocupado]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 10000);
    return () => clearTimeout(t);
  }, [aviso]);

  const visibles = useMemo(() => {
    const l = datos.items.filter((i) => i.tipo === modo);
    return ordenAZ ? [...l].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) : l;
  }, [datos.items, modo, ordenAZ]);

  // Llevar la vista al último nombre que se acaba de dictar.
  useEffect(() => {
    if (!resaltados.length) return;
    const ultimo = resaltados[resaltados.length - 1];
    const idx = visibles.findIndex((i) => i.id === ultimo);
    if (idx >= 0) {
      setTimeout(() => listaRef.current?.scrollToIndex({ index: idx, viewPosition: 0.5, animated: true }), 150);
    }
  }, [resaltados]); // eslint-disable-line react-hooks/exhaustive-deps

  const totales = useMemo(() => {
    const de = (t: Tipo) => datos.items.filter((i) => i.tipo === t);
    return {
      falta: { piezas: de('falta').reduce((s, i) => s + (i.cantidad ?? 0), 0), nombres: de('falta').length },
      sobra: { piezas: de('sobra').reduce((s, i) => s + (i.cantidad ?? 0), 0), nombres: de('sobra').length },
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
      return `${titulo} (${totales[t].piezas})\n${l.map((i) => `${i.nombre} ${i.cantidad ?? '—'}`).join('\n')}`;
    };
    const texto = [`Llaveros ${fecha}`, bloque('falta', 'FALTAN'), bloque('sobra', 'SOBRAN')]
      .filter(Boolean)
      .join('\n\n');
    Share.share({ message: texto });
  };

  const nuevoConteo = () =>
    Alert.alert('¿Empezar conteo nuevo?', 'Se borran las cantidades. La lista de nombres se queda.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Empezar nuevo',
        style: 'destructive',
        onPress: () => {
          setDatos((d) => ({ ...d, items: [] }));
          setVerAjustes(false);
        },
      },
    ]);

  const pulsarMic = () => {
    if (dictado.estado === 'cargando' || dictado.estado === 'procesando') return;
    if (dictado.escuchando) {
      dictado.detener();
      return;
    }
    if (!dictado.disponible) {
      Alert.alert(
        'Micrófono no disponible aquí',
        'Esta versión de la app no trae el motor de voz (por ejemplo, en Expo Go). Usa “Escribir” y el micrófono de tu teclado.',
      );
      setVerEscribir(true);
      return;
    }
    dictado.iniciar();
  };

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
          <BotonChico texto="⚙︎" onPress={() => setVerAjustes(true)} etiqueta="Ajustes" />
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
            onElegir={(nombre) =>
              setDatos((d) => ({
                ...d,
                items: nombre === item.nombre
                  ? d.items.map((i) => (i.id === item.id ? { ...i, dudas: undefined } : i))
                  : cambiarNombre(d.items, item.id, nombre),
              }))
            }
          />
        )}
      />

      {/* Lo que se va escuchando */}
      {(dictado.ocupado || dictado.error) && (
        <View style={s.escuchando}>
          {dictado.error ? (
            <Text style={[s.escuchandoTexto, { color: C.falta, fontSize: 16 }]} onPress={dictado.limpiarError}>
              {dictado.error}
            </Text>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                {(dictado.procesando || dictado.estado !== 'escuchando') && (
                  <ActivityIndicator size="small" color={C.azul} />
                )}
                <Text style={s.escuchandoTitulo}>
                  {dictado.estado === 'cargando'
                    ? 'Preparando el reconocimiento de voz…'
                    : dictado.estado === 'procesando'
                      ? 'Terminando de procesar…'
                      : `Escuchando (${modo === 'falta' ? 'Faltan' : 'Sobran'}) · sin internet`}
                </Text>
              </View>
              <Text style={s.escuchandoTexto}>
                {dictado.texto || 'Di nombre y cantidad: “Francisco 3, Pablo 4, Ramírez 8”'}
              </Text>
            </>
          )}
        </View>
      )}

      {/* Aviso de lo que se agregó */}
      {aviso && !dictado.ocupado && (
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
        <Pressable style={s.botonLado} onPress={() => setVerEscribir(true)} disabled={dictado.ocupado}>
          <Text style={s.botonLadoIcono}>⌨</Text>
          <Text style={s.botonLadoTexto}>Escribir</Text>
        </Pressable>

        <BotonMicrofono estado={dictado.estado} nivel={dictado.nivel} onPress={pulsarMic} />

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
          procesarEscrito(t);
        }}
      />
      <ModalAjustes
        visible={verAjustes}
        datos={datos}
        onMotor={(motor) => setDatos((d) => ({ ...d, motor }))}
        onNuevo={nuevoConteo}
        onCerrar={() => setVerAjustes(false)}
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
  onElegir,
}: {
  item: Item;
  resaltado: boolean;
  onCantidad: (n: number | null) => void;
  onOpciones: () => void;
  onElegir: (nombre: string) => void;
}) {
  const [texto, setTexto] = useState(item.cantidad === null ? '' : String(item.cantidad));
  useEffect(() => setTexto(item.cantidad === null ? '' : String(item.cantidad)), [item.cantidad]);
  const color = item.tipo === 'falta' ? C.falta : C.sobra;
  const n = item.cantidad ?? 0;

  return (
    <View style={[s.fila, { borderLeftColor: color }, resaltado && { backgroundColor: C.nuevo }]}>
      <View style={s.filaArriba}>
        <Pressable style={{ flex: 1 }} onPress={onOpciones} onLongPress={onOpciones} hitSlop={6}>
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
      </View>
      {!!item.dudas?.length && (
        <View style={s.dudas}>
          <Text style={s.dudasTexto}>¿Seguro? También se parece a:</Text>
          {item.dudas.map((d) => (
            <Pressable key={d} style={s.dudaBoton} onPress={() => onElegir(d)}>
              <Text style={s.dudaBotonTexto}>{d}</Text>
            </Pressable>
          ))}
          <Pressable style={[s.dudaBoton, { borderColor: C.borde }]} onPress={() => onElegir(item.nombre)}>
            <Text style={[s.dudaBotonTexto, { color: C.suave }]}>Sí, {item.nombre}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function BotonMicrofono({
  estado,
  nivel,
  onPress,
}: {
  estado: 'inactivo' | 'cargando' | 'escuchando' | 'procesando';
  nivel: number;
  onPress: () => void;
}) {
  const anillo = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anillo, { toValue: estado === 'escuchando' ? nivel : 0, duration: 90, useNativeDriver: true }).start();
  }, [nivel, estado, anillo]);
  const escuchando = estado === 'escuchando';
  const ocupado = estado === 'cargando' || estado === 'procesando';

  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={escuchando ? 'Terminar de dictar' : 'Dictar nombres'}
      style={{ alignItems: 'center' }}
    >
      <View style={{ width: 96, height: 96, alignItems: 'center', justifyContent: 'center' }}>
        {/* Anillo que crece con la voz: confirma que el micrófono sí oye */}
        <Animated.View
          style={[
            s.micAnillo,
            {
              opacity: escuchando ? 0.25 : 0,
              transform: [{ scale: anillo.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }],
            },
          ]}
        />
        <View style={[s.mic, escuchando && { backgroundColor: C.falta }, ocupado && { backgroundColor: C.suave }]}>
          {ocupado ? (
            <ActivityIndicator color="#fff" size="large" />
          ) : escuchando ? (
            <View style={s.micParar} />
          ) : (
            <IconoMic />
          )}
        </View>
      </View>
      <Text style={s.micTexto}>
        {estado === 'cargando' ? 'Preparando' : estado === 'procesando' ? 'Procesando' : escuchando ? 'Terminar' : 'Dictar'}
      </Text>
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

function BotonChico({ texto, onPress, etiqueta }: { texto: string; onPress: () => void; etiqueta?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={etiqueta ?? texto}
      style={({ pressed }) => [s.chico, pressed && { opacity: 0.6 }]}
    >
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
        También entiende “faltan…”, “sobran…”, “Pablo más 2”, “borra a Juan” y “no, perdón, 5” para corregir.
      </Text>
      {!hayCatalogo && (
        <Text style={[s.vacioTexto, { marginTop: 16, color: C.azul }]}>
          Consejo: primero pon tus nombres en “Lista” (puedes tomarle foto a la hoja) para que los reconozca
          mejor.
        </Text>
      )}
    </View>
  );
}

function BotonesFoto({ onTexto }: { onTexto: (texto: string) => void }) {
  const [leyendo, setLeyendo] = useState(false);
  const leer = async (origen: 'camara' | 'galeria') => {
    try {
      setLeyendo(true);
      const t = await leerFoto(origen);
      if (t !== null) {
        if (!t.trim()) Alert.alert('No se encontró texto', 'Intenta con más luz y la hoja derecha.');
        else onTexto(t);
      }
    } catch (e) {
      Alert.alert('No se pudo leer la foto', e instanceof Error ? e.message : String(e));
    } finally {
      setLeyendo(false);
    }
  };
  return (
    <View style={s.filaFoto}>
      {leyendo ? (
        <View style={[s.botonFoto, { flex: 1 }]}>
          <ActivityIndicator color={C.azul} />
          <Text style={s.botonFotoTexto}>Leyendo la foto…</Text>
        </View>
      ) : (
        <>
          <Pressable style={s.botonFoto} onPress={() => leer('camara')}>
            <Text style={s.botonFotoTexto}>📷 Tomar foto</Text>
          </Pressable>
          <Pressable style={s.botonFoto} onPress={() => leer('galeria')}>
            <Text style={s.botonFotoTexto}>🖼 Elegir foto</Text>
          </Pressable>
        </>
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
            Los nombres y apellidos que manejas, uno por renglón. Así la app los escribe bien aunque se escuchen
            diferente. Puedes tomarle foto a tu hoja. {cuantos} nombres.
          </Text>
          <View style={{ paddingHorizontal: 16 }}>
            <BotonesFoto
              onTexto={(t) => {
                const nuevos = leerLista(t);
                setTexto((actual) => leerLista(`${actual}\n${nuevos.join('\n')}`).join('\n'));
                Alert.alert('Foto leída', `Se encontraron ${nuevos.length} nombres. Revísalos antes de guardar.`);
              }}
            />
          </View>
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
      <KeyboardAvoidingView style={s.fondoOscuro} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={{ flex: 1 }} onPress={onCerrar} />
        <View style={s.hoja}>
          <Text style={s.hojaTitulo}>Escribir nombres ({modo === 'falta' ? 'Faltan' : 'Sobran'})</Text>
          <Text style={[s.modalAyuda, { paddingHorizontal: 0 }]}>
            Escribe “Pablo 4, Juan 2, Ramírez 8”, o tómale foto a tus notas.
          </Text>
          <BotonesFoto onTexto={(t) => setTexto((a) => (a ? `${a}\n` : '') + limpiarOCR(t))} />
          <TextInput
            style={[s.areaTexto, { minHeight: 90, maxHeight: 220, flex: 0, marginHorizontal: 0 }]}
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

function ModalAjustes({
  visible,
  datos,
  onMotor,
  onNuevo,
  onCerrar,
}: {
  visible: boolean;
  datos: Datos;
  onMotor: (m: NombreMotor) => void;
  onNuevo: () => void;
  onCerrar: () => void;
}) {
  const opciones: { id: NombreMotor; titulo: string; texto: string }[] = [
    {
      id: 'whisper',
      titulo: 'Whisper (recomendado)',
      texto:
        'Inteligencia artificial de reconocimiento de voz incluida dentro de la app. Funciona 100% sin internet en cualquier celular y usa tu lista de nombres para acertar mejor.',
    },
    {
      id: 'telefono',
      titulo: 'Motor del teléfono',
      texto:
        'El reconocimiento de voz del propio celular, forzado a trabajar sin internet. Es más ligero, pero necesita tener descargado el español sin conexión.',
    },
  ];
  const descargar = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { MotorTelefono } = require('./src/voz/telefono');
      const r = await MotorTelefono.descargarIdioma();
      Alert.alert('Español sin conexión', r?.message ?? 'Listo.');
    } catch (e) {
      Alert.alert('No se pudo abrir la descarga', String(e));
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaView style={s.raiz} edges={['top', 'bottom']}>
        <View style={s.modalEncabezado}>
          <View style={{ width: 60 }} />
          <Text style={s.modalTitulo}>Ajustes</Text>
          <Pressable onPress={onCerrar} hitSlop={10} style={{ width: 60, alignItems: 'flex-end' }}>
            <Text style={s.modalGuardar}>Listo</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Text style={s.seccion}>Motor de voz</Text>
          {opciones.map((o) => {
            const activo = datos.motor === o.id;
            return (
              <Pressable key={o.id} onPress={() => onMotor(o.id)} style={[s.opcion, activo && s.opcionActiva]}>
                <View style={[s.radio, activo && s.radioActivo]} />
                <View style={{ flex: 1 }}>
                  <Text style={s.opcionTitulo}>{o.titulo}</Text>
                  <Text style={s.opcionTexto}>{o.texto}</Text>
                  {o.id === 'telefono' && activo && Platform.OS === 'android' && (
                    <Pressable onPress={descargar} style={{ marginTop: 8 }}>
                      <Text style={s.chicoTexto}>Descargar español sin conexión</Text>
                    </Pressable>
                  )}
                </View>
              </Pressable>
            );
          })}

          <Text style={[s.seccion, { marginTop: 12 }]}>Privacidad</Text>
          <Text style={s.opcionTexto}>
            La app no usa internet: la voz, las fotos y tus listas se procesan y se guardan solo en este celular.
          </Text>

          <Text style={[s.seccion, { marginTop: 12 }]}>Conteo</Text>
          <Text style={s.opcionTexto}>
            {datos.items.length} nombres en el conteo · {datos.catalogo.length} en la lista.
          </Text>
          <Pressable style={[s.botonGrande, { backgroundColor: C.falta }]} onPress={onNuevo}>
            <Text style={s.botonGrandeTexto}>Empezar conteo nuevo</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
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
    backgroundColor: C.tarjeta,
    borderRadius: 12,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 8,
    marginBottom: 8,
    borderLeftWidth: 5,
  },
  filaArriba: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dudas: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 },
  dudasTexto: { fontSize: 13, color: C.duda, fontWeight: '700' },
  dudaBoton: { borderWidth: 1.5, borderColor: C.duda, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  dudaBotonTexto: { fontSize: 14, fontWeight: '700', color: C.texto },
  micAnillo: { position: 'absolute', width: 96, height: 96, borderRadius: 48, backgroundColor: C.falta },
  filaFoto: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  botonFoto: {
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: C.tarjeta,
    borderWidth: 1,
    borderColor: C.borde,
  },
  botonFotoTexto: { fontSize: 15, fontWeight: '700', color: C.azul },
  seccion: { fontSize: 13, fontWeight: '800', color: C.suave, textTransform: 'uppercase', letterSpacing: 0.5 },
  opcion: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: C.tarjeta,
    borderWidth: 2,
    borderColor: C.borde,
  },
  opcionActiva: { borderColor: C.azul },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.borde, marginTop: 2 },
  radioActivo: { borderColor: C.azul, borderWidth: 7 },
  opcionTitulo: { fontSize: 17, fontWeight: '800', color: C.texto, marginBottom: 4 },
  opcionTexto: { fontSize: 14, color: C.suave, lineHeight: 20 },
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
    paddingTop: 2,
    paddingBottom: 4,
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
