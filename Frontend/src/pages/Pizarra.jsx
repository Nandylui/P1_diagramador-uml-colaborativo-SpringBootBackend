//src/pages/Pizarra.jsx

import { API_URL } from "../config";
import { useState, useRef, useEffect, useCallback } from "react";
import { io } from "socket.io-client";
import {
  ArrowLeft,
  Send,
  Mic,
  Camera,
  ChevronDown,
  Trash2,
  Plus,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Upload,
  Download,
  Code,
  Smartphone,
  Undo2,
  Redo2,
} from "lucide-react";
import { avisar } from "../utils/avisos";
import { useHistorial } from "../utils/historial";
import { useNavigate, useParams } from "react-router-dom";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  applyNodeChanges,
  applyEdgeChanges,
  addEdge,
  updateEdge,
} from "reactflow";
import "reactflow/dist/style.css";
import ReactMarkdown from "react-markdown";
import {
  buscarEnlace,
  completarIntermedias,
  crearIntermedia,
  esMuchosAMuchos,
  limpiarIntermedias,
  sincronizarRenombre,
  nombreDeClase,
  estereotipoDeClase,
  armarEtiqueta,
  ESTEREOTIPOS,
} from "../utils/intermedias";
import { diagramaDesdeImagen } from "../utils/imagen";
import { asignarConexiones } from "../utils/conexiones";
import {
  resolverNodo,
  posicionLibre,
  diagramaUsaId,
  tipoIdDelDiagrama,
  tieneId,
  normalizarNombre,
} from "../utils/operacionesIA";
import {
  aplicarOperacionesAristas,
  aplicarOperacionesFoto,
  aplicarOperacionesNodos,
  calcularOperaciones,
  tomarFoto,
} from "../utils/colaboracion";
import remarkGfm from "remark-gfm";
import {
  UmlClassNode,
  AssociativeLinkEdge,
  CustomUMLEdge,
} from "../components/diagrama/ElementosUML";

const nodeTypes = { umlClass: UmlClassNode };
const edgeTypes = {
  umlEdge: CustomUMLEdge,
  associativeLink: AssociativeLinkEdge,
};

// ==========================================
// COMPONENTE PRINCIPAL: PIZARRA
// ==========================================
export default function Pizarra() {
  const { id } = useParams();
  const navigate = useNavigate();

  // En pantallas chicas (celular) los paneles empiezan cerrados para dejar ver el lienzo
  const pantallaAncha = () => window.innerWidth >= 768;
  const [mostrarPanelIzquierdo, setMostrarPanelIzquierdo] = useState(pantallaAncha);
  const [mostrarPanelDerecho, setMostrarPanelDerecho] = useState(pantallaAncha);
  // En pantallas táctiles arrastrar el lienzo lo mueve (no hace selección por recuadro)
  const [esTactil] = useState(() => window.matchMedia?.("(pointer: coarse)").matches ?? false);

  const [menuArchivoAbierto, setMenuArchivoAbierto] = useState(false);
  const menuRef = useRef(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null); // NUEVA REF PARA LA CÁMARA
  const [fileHandle, setFileHandle] = useState(null);

  const [promptIA, setPromptIA] = useState("");
  const [promptConsulta, setPromptConsulta] = useState("");

  const [pestanaIA, setPestanaIA] = useState("editar");

  const [cargandoIA, setCargandoIA] = useState(false);
  const [escuchando, setEscuchando] = useState(false);

  const [mensajesConsulta, setMensajesConsulta] = useState([]);
  const [cargandoConsulta, setCargandoConsulta] = useState(false);
  const [errorConsulta, setErrorConsulta] = useState("");
  const [cargandoHistorialConsulta, setCargandoHistorialConsulta] =
    useState(false);

  const consultaEndRef = useRef(null);

  const recognitionRef = useRef(null);

  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);

  // En modo individual no hay nada que cargar del servidor
  const [cargandoInicial, setCargandoInicial] = useState(id !== "individual");
  const { deshacer, rehacer, puedeDeshacer, puedeRehacer } = useHistorial(
    nodes,
    edges,
    setNodes,
    setEdges,
    !cargandoInicial,
  );

  const reactFlowWrapper = useRef(null);
  const [reactFlowInstance, setReactFlowInstance] = useState(null);
  const [relacionActiva, setRelacionActiva] = useState("Asociación");

  const [nodoSeleccionado, setNodoSeleccionado] = useState(null);
  const [aristaSeleccionada, setAristaSeleccionada] = useState(null);

  const socketRef = useRef(null);
  // Última versión del diagrama que se compartió con la sala (para enviar solo los cambios)
  const fotoRef = useRef(tomarFoto([], []));
  const temporizadorEnvioRef = useRef(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const [usuariosConectados, setUsuariosConectados] = useState([]);
  const [conectado, setConectado] = useState(false);

  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
  }, [nodes, edges]);

  useEffect(() => {
    if (id === "individual") return;

    const token = sessionStorage.getItem("token");
    const socket = io(API_URL, { auth: { token } });
    socketRef.current = socket;

    // Al conectar (o reconectar) se pide el estado actual de la sala
    socket.on("connect", () => {
      setConectado(true);
      socket.emit("unirse-pizarra", id, (respuesta) => {
        if (!respuesta?.ok) {
          avisar(respuesta?.error || "No se pudo entrar a la sala", "error");
          setCargandoInicial(false);
          return;
        }
        const diagrama = respuesta.diagrama || {};
        const nuevosNodos = diagrama.nodes || [];
        const nuevasAristas = diagrama.edges || [];
        fotoRef.current = tomarFoto(nuevosNodos, nuevasAristas);
        setNodes(nuevosNodos);
        setEdges(nuevasAristas);
        setCargandoInicial(false);
      });
    });

    socket.on("disconnect", () => setConectado(false));

    socket.on("connect_error", (error) => {
      console.error("Error de conexión en tiempo real:", error.message);
      setConectado(false);
      setCargandoInicial(false);
      if (error.message === "No autorizado") {
        // Token vencido o inválido: se vuelve a iniciar sesión
        socket.disconnect();
        sessionStorage.removeItem("token");
        avisar("Tu sesión expiró. Vuelve a iniciar sesión.", "error");
        setTimeout(() => window.location.assign("/login"), 1500);
      }
    });

    // Cambios parciales de otros colaboradores
    socket.on("cambios-diagrama", ({ operaciones }) => {
      if (!Array.isArray(operaciones)) return;
      fotoRef.current = aplicarOperacionesFoto(fotoRef.current, operaciones);
      setNodes((nds) => aplicarOperacionesNodos(nds, operaciones));
      setEdges((eds) => aplicarOperacionesAristas(eds, operaciones));
    });

    socket.on("usuarios-sala", (lista) => setUsuariosConectados(lista || []));

    return () => {
      clearTimeout(temporizadorEnvioRef.current);
      socket.emit("salir-pizarra", id);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [id]);

  useEffect(() => {
    consultaEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [mensajesConsulta, cargandoConsulta]);

  // Recuperar conversación compartida de la sala
  useEffect(() => {
    if (!id || id === "individual") return;

    const cargarMensajesConsulta = async () => {
      setCargandoHistorialConsulta(true);
      setErrorConsulta("");

      try {
        const token = sessionStorage.getItem("token")

        const respuesta = await fetch(
          `${API_URL}/api/ia/chat/${id}/mensajes`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        );

        const data = await respuesta.json();

        if (!respuesta.ok) {
          throw new Error(data.error || data.message || "No se pudo cargar el historial");
        }

        setMensajesConsulta(data.mensajes || []);
      } catch (error) {
        console.error("Error al cargar consultas:", error);
        setErrorConsulta(error.message);
      } finally {
        setCargandoHistorialConsulta(false);
      }
    };

    cargarMensajesConsulta();
  }, [id]);

  // Recibir nuevas consultas de otros colaboradores
  useEffect(() => {
    const socket = socketRef.current;

    if (!socket || !id || id === "individual") return;

    const recibirMensajeConsulta = (data) => {
      const nuevosMensajes = [data.pregunta, data.respuesta].filter(Boolean);

      setMensajesConsulta((anteriores) => {
        const idsExistentes = new Set(
          anteriores.map((mensaje) => String(mensaje.id)),
        );

        const mensajesNuevos = nuevosMensajes.filter(
          (mensaje) => !idsExistentes.has(String(mensaje.id)),
        );

        return [...anteriores, ...mensajesNuevos];
      });
    };

    socket.on("nuevo-mensaje-chat", recibirMensajeConsulta);

    return () => {
      socket.off("nuevo-mensaje-chat", recibirMensajeConsulta);
    };
  }, [id]);

  // Envía a la sala solo los nodos/relaciones que cambiaron (agrupados cada 60 ms).
  // El servidor los reparte a los demás y guarda el diagrama en la BD.
  useEffect(() => {
    if (id === "individual" || !socketRef.current || cargandoInicial) return;
    if (temporizadorEnvioRef.current) return;

    temporizadorEnvioRef.current = setTimeout(() => {
      temporizadorEnvioRef.current = null;
      const socket = socketRef.current;
      if (!socket || !socket.connected) return;
      const { operaciones, foto } = calcularOperaciones(
        fotoRef.current,
        nodesRef.current,
        edgesRef.current,
      );
      if (operaciones.length === 0) return;
      fotoRef.current = foto;
      socket.emit("cambios-diagrama", { salaId: id, operaciones });
    }, 60);
  }, [nodes, edges, id, cargandoInicial]);

  const onNodesChange = useCallback(
    (changes) => setNodes((nds) => applyNodeChanges(changes, nds)),
    [],
  );
  const onEdgesChange = useCallback(
    (changes) => setEdges((eds) => applyEdgeChanges(changes, eds)),
    [],
  );

  const onEdgeUpdate = useCallback(
    (oldEdge, newConnection) => {
      // Se conserva el id para que la clase intermedia siga unida a su relación
      const aristas = updateEdge(oldEdge, newConnection, edgesRef.current, {
        shouldReplaceId: false,
      });
      const cambioDeClase =
        newConnection.source !== oldEdge.source ||
        newConnection.target !== oldEdge.target;
      if (!cambioDeClase) {
        setEdges(aristas);
        return;
      }

      // Si la relación pasó a otra clase, su intermedia se rehace con los nombres nuevos
      let nuevosNodos = nodesRef.current;
      let nuevasAristas = aristas;
      const enlace = buscarEnlace(aristas, oldEdge);
      if (enlace) {
        nuevosNodos = nuevosNodos.filter((n) => n.id !== enlace.source);
        nuevasAristas = nuevasAristas.filter((e) => e.id !== enlace.id);
      }
      const editada = nuevasAristas.find((e) => e.id === oldEdge.id);
      if (editada && esMuchosAMuchos(editada)) {
        const creada = crearIntermedia(editada, nuevosNodos);
        if (creada) {
          nuevosNodos = [...nuevosNodos, creada.nodo];
          nuevasAristas = [...nuevasAristas, creada.enlace];
        }
      }
      setNodes(nuevosNodos);
      setEdges(nuevasAristas);
    },
    [setEdges, setNodes],
  );

  const onConnect = useCallback(
    (params) => {
      const newEdge = {
        ...params,
        type: "umlEdge",
        data: {
          label: relacionActiva,
          fromMultiplicity: [
            "Agregación",
            "Composición",
            "Asociación",
          ].includes(relacionActiva)
            ? "1"
            : "",
          toMultiplicity: ["Agregación", "Composición", "Asociación"].includes(
            relacionActiva,
          )
            ? "0..*"
            : "",
        },
      };
      setEdges((eds) => addEdge(newEdge, eds));
    },
    [relacionActiva, setEdges],
  );

  const onDragStart = (event, nodeType) => {
    event.dataTransfer.setData("application/reactflow", nodeType);
    event.dataTransfer.effectAllowed = "move";
  };

  const onDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  // Crea una clase (o interfaz, abstracta, enumeración) en la posición indicada
  const agregarNodo = useCallback((type, position) => {
      const plantillas = {
        umlClass: {
          label: "NuevaClase",
          atributos: ["+ nuevoAtributo: String"],
          metodos: ["+ nuevoMetodo(): void"],
        },
        umlInterface: {
          label: "<<interface>>\nNuevaInterfaz",
          atributos: [],
          metodos: ["+ nuevoMetodo(): void"],
        },
        umlAbstract: {
          label: "<<abstract>>\nClaseAbstracta",
          atributos: ["# nuevoAtributo: String"],
          metodos: ["+ nuevoMetodo(): void"],
        },
        umlEnum: {
          label: "<<enumeration>>\nNuevaEnumeracion",
          atributos: ["VALOR_1", "VALOR_2"],
          metodos: [],
        },
      };

      const newNode = {
        id: `nodo-${Date.now()}`,
        type: "umlClass",
        position,
        data: { ...(plantillas[type] || plantillas.umlClass) },
      };
      setNodes((nds) => nds.concat(newNode));
  }, []);

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/reactflow");
      if (!type || !reactFlowInstance) return;
      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      agregarNodo(type, position);
    },
    [reactFlowInstance, agregarNodo],
  );

  // Tocar un elemento de la paleta lo agrega al centro del lienzo (en el celular no se puede arrastrar)
  const agregarDesdePaleta = (type) => {
    if (!reactFlowInstance) return;
    const caja = reactFlowWrapper.current?.getBoundingClientRect();
    const centro = caja
      ? { x: caja.left + caja.width / 2, y: caja.top + caja.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const p = reactFlowInstance.screenToFlowPosition(centro);
    const desfase = (nodes.length % 5) * 24; // para que no queden exactamente encima
    agregarNodo(type, { x: p.x - 100 + desfase, y: p.y - 60 + desfase });
    if (!pantallaAncha()) setMostrarPanelIzquierdo(false);
  };

  const onNodeClick = (_, node) => {
    setNodoSeleccionado(node);
    setAristaSeleccionada(null);
  };

  const onEdgeClick = (_, edge) => {
    setAristaSeleccionada(edge);
    setNodoSeleccionado(null);
  };

  const onPaneClick = () => {
    setNodoSeleccionado(null);
    setAristaSeleccionada(null);
  };

  const actualizarNodo = (idNodo, nuevosDatos) => {
    const nodoAnterior = nodes.find((n) => n.id === idNodo);
    if (!nodoAnterior) return;
    const nodoActualizado = {
      ...nodoAnterior,
      data: { ...nodoAnterior.data, ...nuevosDatos },
    };
    let nuevosNodos = nodes.map((n) => (n.id === idNodo ? nodoActualizado : n));
    // Si cambió el nombre, las clases intermedias que la usan se actualizan
    if (
      nuevosDatos.label !== undefined &&
      nuevosDatos.label !== nodoAnterior.data.label
    ) {
      nuevosNodos = sincronizarRenombre(
        nuevosNodos,
        edges,
        idNodo,
        nodoAnterior.data.label,
        nuevosDatos.label,
      );
    }
    setNodes(nuevosNodos);
    setNodoSeleccionado(nodoActualizado);
  };

  // Mantiene coherentes las clases intermedias: se borran junto con su relación
  // o con una de sus clases, y se quitan las líneas punteadas huérfanas.
  useEffect(() => {
    const revisado = limpiarIntermedias(nodes, edges);
    if (!revisado.cambio) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- corrección puntual, no se repite
    setNodes(revisado.nodes);
    setEdges(revisado.edges);
    setNodoSeleccionado((sel) =>
      sel && !revisado.nodes.some((n) => n.id === sel.id) ? null : sel,
    );
  }, [nodes, edges]);

  const eliminarNodoSeleccionado = () => {
    setNodes((nds) => nds.filter((n) => n.id !== nodoSeleccionado.id));
    setEdges((eds) =>
      eds.filter(
        (e) =>
          e.source !== nodoSeleccionado.id && e.target !== nodoSeleccionado.id,
      ),
    );
    setNodoSeleccionado(null);
  };

  const actualizarArista = (idArista, nuevosDatos) => {
    const actual = edges.find((e) => e.id === idArista);
    if (!actual) return;
    const actualizada = { ...actual, data: { ...actual.data, ...nuevosDatos } };
    setEdges(edges.map((e) => (e.id === idArista ? actualizada : e)));
    setAristaSeleccionada(actualizada);
  };

  const eliminarAristaSeleccionada = () => {
    setEdges((eds) => eds.filter((e) => e.id !== aristaSeleccionada.id));
    setAristaSeleccionada(null);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target))
        setMenuArchivoAbierto(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleNuevoDiagrama = () => {
    if (
      window.confirm(
        "¿Estás seguro de crear un nuevo diagrama? Se perderán los cambios no guardados.",
      )
    ) {
      setNodes([]);
      setEdges([]);
      setNodoSeleccionado(null);
      setAristaSeleccionada(null);
      setFileHandle(null);
    }
    setMenuArchivoAbierto(false);
  };

  const handleAbrirClick = async () => {
    if (window.showOpenFilePicker) {
      try {
        const [handle] = await window.showOpenFilePicker({
          types: [
            {
              description: "JSON Files",
              accept: { "application/json": [".json"] },
            },
          ],
        });
        setFileHandle(handle);
        const file = await handle.getFile();
        const text = await file.text();
        const contenido = JSON.parse(text);
        if (contenido.nodes && contenido.edges) {
          setNodes(contenido.nodes);
          setEdges(contenido.edges);
          setNodoSeleccionado(null);
          setAristaSeleccionada(null);
        } else {
          avisar(
            "El archivo JSON no tiene un formato válido para este diagrama.",
            "error",
          );
        }
      } catch {
        console.log("Apertura cancelada");
      }
    } else {
      fileInputRef.current.click();
    }
    setMenuArchivoAbierto(false);
  };

  const handleArchivoSeleccionado = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const contenido = JSON.parse(e.target.result);
        if (contenido.nodes && contenido.edges) {
          setNodes(contenido.nodes);
          setEdges(contenido.edges);
          setNodoSeleccionado(null);
          setAristaSeleccionada(null);
        } else {
          avisar(
            "El archivo JSON no tiene un formato válido para este diagrama.",
            "error",
          );
        }
      } catch {
        avisar(
          "Error al leer el archivo. Asegúrate de que sea un archivo JSON válido.",
          "error",
        );
      }
    };
    reader.readAsText(file);
    event.target.value = null;
  };

  const handleGuardarDiagrama = async () => {
    const diagramaJSON = JSON.stringify({ nodes, edges }, null, 2);

    if (id === "individual" && window.showSaveFilePicker && fileHandle) {
      try {
        const writable = await fileHandle.createWritable();
        await writable.write(diagramaJSON);
        await writable.close();
      } catch (error) {
        console.error("Error al sobreescribir el archivo", error);
      }
    } else {
      handleGuardarComoDiagrama();
    }
    setMenuArchivoAbierto(false);
  };

  const handleGuardarComoDiagrama = async () => {
    const diagramaJSON = JSON.stringify({ nodes, edges }, null, 2);

    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: `diagrama_uml_${Date.now()}.json`,
          types: [
            {
              description: "JSON Files",
              accept: { "application/json": [".json"] },
            },
          ],
        });
        setFileHandle(handle);
        const writable = await handle.createWritable();
        await writable.write(diagramaJSON);
        await writable.close();
      } catch {
        console.log("Guardado cancelado");
      }
    } else {
      const blob = new Blob([diagramaJSON], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `diagrama_uml_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    setMenuArchivoAbierto(false);
  };

  const handleImportarXMI = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xmi,.xml";
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const formData = new FormData();
      formData.append("file", file);

      try {
        const token = sessionStorage.getItem("token")
        const respuesta = await fetch(
          `${API_URL}/api/xmi/importar`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
            body: formData,
          },
        );

        if (!respuesta.ok) throw new Error("Error al importar el archivo XMI");

        const data = await respuesta.json();
        if (data.diagrama && data.diagrama.nodes) {
          setNodes(data.diagrama.nodes);
          setEdges(asignarConexiones(data.diagrama.edges || [], data.diagrama.nodes));
        } else {
          avisar("El archivo no contiene un diagrama compatible.", "error");
        }
      } catch (err) {
        avisar(err.message, "error");
      }
    };
    input.click();
  };

  const handleExportarXMI = async () => {
    try {
      const token = sessionStorage.getItem("token")
      const respuesta = await fetch(`${API_URL}/api/xmi/exportar`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nodes, edges }),
      });

      if (!respuesta.ok) throw new Error("Error al exportar a XMI");

      const blob = await respuesta.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `diagrama_${Date.now()}.xmi`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      avisar(err.message, "error");
    }
  };

  // Descarga el backend Spring Boot ("spring") o la app móvil Flutter ("flutter")
  const handleExportarProyecto = async (tipo) => {
    try {
      const token = sessionStorage.getItem("token")
      const respuesta = await fetch(
        `${API_URL}/api/salas/exportar/${tipo}-local`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ nodes, edges }),
        },
      );

      if (!respuesta.ok) {
        const data = await respuesta.json().catch(() => ({}));
        throw new Error(
          data.error ||
            (tipo === "flutter"
              ? "Error al generar la app Flutter"
              : "Error al generar el proyecto Spring Boot"),
        );
      }

      const blob = await respuesta.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download =
        tipo === "flutter" ? `app-flutter.zip` : `proyecto-springboot.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      avisar(err.message, "error");
    }
  };

  const manejarVoz = () => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      avisar("Tu navegador no soporta el dictado por voz. Usa Chrome o Edge.", "error");
      return;
    }
    if (escuchando) {
      if (recognitionRef.current) recognitionRef.current.stop();
      setEscuchando(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = "es-ES";
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onstart = () => setEscuchando(true);
    recognition.onresult = (event) => {
      const current = event.resultIndex;
      const textoDictado = event.results[current][0].transcript;
      setPromptIA((prev) => (prev ? prev + " " : "") + textoDictado);
    };
    recognition.onerror = () => setEscuchando(false);
    recognition.onend = () => setEscuchando(false);
    recognition.start();
  };

  
const manejarGeneracionIA = async () => {
  if (!promptIA.trim()) return;

  setCargandoIA(true);

  try {
    const token = sessionStorage.getItem("token");

    const respuesta = await fetch(`${API_URL}/api/ia/generar`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt: promptIA,
        diagrama: { nodes, edges },
      }),
    });

    const data = await respuesta.json();

    if (!respuesta.ok) {
      throw new Error(data.detalle || data.error || "Error en el servidor");
    }

    const operaciones = data.operaciones || [];

    if (operaciones.length === 0) {
      avisar("La IA no encontró una modificación válida para realizar.");
      return;
    }

    // Trabajamos sobre copias del diagrama actual.
    let nuevosNodos = [...nodes];
    let nuevasAristas = [...edges];

    // La IA no conoce los ids que la pizarra da a las clases nuevas: puede referirse a
    // ellas con un id temporal o por su nombre. Aquí se traducen al id real.
    const temporales = new Map();
    const nodosCreados = [];
    const avisos = [];
    const usaId = diagramaUsaId(nodes);
    const tipoId = tipoIdDelDiagrama(nodes);

    // Compara nombres de métodos y atributos de forma flexible.
    const coincideElemento = (elemento, buscado) => {
      if (!elemento || !buscado) return false;

      const textoElemento = elemento.toLowerCase().replace(/\s+/g, "");
      const textoBuscado = buscado.toLowerCase().replace(/\s+/g, "");

      return (
        textoElemento === textoBuscado ||
        textoElemento.includes(textoBuscado) ||
        textoBuscado.includes(textoElemento)
      );
    };

    operaciones.forEach((operacionIA, index) => {
      const operacion = { ...operacionIA };
      if (operacion.nodoId) {
        operacion.nodoId =
          resolverNodo(operacion.nodoId, nuevosNodos, temporales) ?? operacion.nodoId;
      }

      switch (operacion.accion) {

        // CREAR CLASE
        case "crear_clase": {
          const nombre = operacion.nombre?.trim();

          if (!nombre) break;

          const existente = nuevosNodos.find(
            (nodo) =>
              !nodo.data?.intermedia &&
              normalizarNombre(nombreDeClase(nodo.data.label)) === normalizarNombre(nombre)
          );

          if (existente) {
            // Si la IA la vuelve a "crear", sus relaciones apuntan a la clase que ya existe
            console.warn(`La clase ${nombre} ya existe.`);
            if (operacion.id) temporales.set(String(operacion.id).trim(), existente.id);
            break;
          }

          const nuevoId = `${nombre}_${Date.now()}_${index}`;
          if (operacion.id) temporales.set(String(operacion.id).trim(), nuevoId);
          temporales.set(normalizarNombre(nombre), nuevoId);

          const textoEstereotipo = String(operacion.estereotipo || "class").toLowerCase();
          const estereotipo = textoEstereotipo.startsWith("enum")
            ? "enum"
            : ESTEREOTIPOS[textoEstereotipo]
              ? textoEstereotipo
              : "class";

          // Si las demás clases tienen "id", la nueva también lo lleva
          let atributos = Array.isArray(operacion.atributos) ? operacion.atributos : [];
          if (usaId && (estereotipo === "class" || estereotipo === "abstract") && !tieneId(atributos)) {
            atributos = [`+ id: ${tipoId}`, ...atributos];
          }

          nuevosNodos.push({
            id: nuevoId,
            type: "umlClass",
            // Posición provisional; al final se ubica junto a la clase con la que se relaciona
            position: posicionLibre(nuevosNodos),
            data: {
              label: armarEtiqueta(nombre, estereotipo),
              atributos,
              metodos: Array.isArray(operacion.metodos) ? operacion.metodos : [],
            },
          });
          nodosCreados.push(nuevoId);

          break;
        }

        // ELIMINAR CLASE
        case "eliminar_clase": {
          const existe = nuevosNodos.some(
            (nodo) => nodo.id === operacion.nodoId
          );

          if (!existe) break;

          nuevosNodos = nuevosNodos.filter(
            (nodo) => nodo.id !== operacion.nodoId
          );

          // También eliminamos las relaciones conectadas a esa clase.
          nuevasAristas = nuevasAristas.filter(
            (arista) =>
              arista.source !== operacion.nodoId &&
              arista.target !== operacion.nodoId
          );

          break;
        }

        // AGREGAR ATRIBUTO
        case "agregar_atributo": {
          nuevosNodos = nuevosNodos.map((nodo) => {
            if (nodo.id !== operacion.nodoId) return nodo;

            const atributos = nodo.data.atributos || [];

            if (
              atributos.some((a) =>
                coincideElemento(a, operacion.atributo)
              )
            ) {
              return nodo;
            }

            return {
              ...nodo,
              data: {
                ...nodo.data,
                atributos: [...atributos, operacion.atributo],
              },
            };
          });

          break;
        }

        // ELIMINAR ATRIBUTO
        case "eliminar_atributo": {
          nuevosNodos = nuevosNodos.map((nodo) => {
            if (nodo.id !== operacion.nodoId) return nodo;

            return {
              ...nodo,
              data: {
                ...nodo.data,
                atributos: (nodo.data.atributos || []).filter(
                  (a) => !coincideElemento(a, operacion.atributo)
                ),
              },
            };
          });

          break;
        }

        // EDITAR ATRIBUTO
        case "editar_atributo": {
          nuevosNodos = nuevosNodos.map((nodo) => {
            if (nodo.id !== operacion.nodoId) return nodo;

            return {
              ...nodo,
              data: {
                ...nodo.data,
                atributos: (nodo.data.atributos || []).map((a) =>
                  coincideElemento(a, operacion.anterior)
                    ? operacion.nuevo
                    : a
                ),
              },
            };
          });

          break;
        }

        // AGREGAR MÉTODO
        case "agregar_metodo": {
          nuevosNodos = nuevosNodos.map((nodo) => {
            if (nodo.id !== operacion.nodoId) return nodo;

            const metodos = nodo.data.metodos || [];

            if (
              metodos.some((m) =>
                coincideElemento(m, operacion.metodo)
              )
            ) {
              return nodo;
            }

            return {
              ...nodo,
              data: {
                ...nodo.data,
                metodos: [...metodos, operacion.metodo],
              },
            };
          });

          break;
        }

        // ELIMINAR MÉTODO
        case "eliminar_metodo": {
          nuevosNodos = nuevosNodos.map((nodo) => {
            if (nodo.id !== operacion.nodoId) return nodo;

            return {
              ...nodo,
              data: {
                ...nodo.data,
                metodos: (nodo.data.metodos || []).filter(
                  (m) => !coincideElemento(m, operacion.metodo)
                ),
              },
            };
          });

          break;
        }

        // EDITAR MÉTODO
        case "editar_metodo": {
          nuevosNodos = nuevosNodos.map((nodo) => {
            if (nodo.id !== operacion.nodoId) return nodo;

            return {
              ...nodo,
              data: {
                ...nodo.data,
                metodos: (nodo.data.metodos || []).map((m) =>
                  coincideElemento(m, operacion.anterior)
                    ? operacion.nuevo
                    : m
                ),
              },
            };
          });

          break;
        }

        // CREAR RELACIÓN
        case "crear_relacion": {
          const refOrigen = operacion.sourceId ?? operacion.source ?? operacion.origen;
          const refDestino = operacion.targetId ?? operacion.target ?? operacion.destino;
          const sourceId = resolverNodo(refOrigen, nuevosNodos, temporales);
          const targetId = resolverNodo(refDestino, nuevosNodos, temporales);

          if (!sourceId || !targetId) {
            avisos.push(
              `No se pudo crear la relación entre "${refOrigen ?? "?"}" y "${refDestino ?? "?"}" porque no se encontró una de las clases.`
            );
            break;
          }

          const tipo = (operacion.tipo || "association").toLowerCase();

          let etiqueta = "Asociación";

          if (tipo.includes("dependency")) etiqueta = "Dependencia";
          else if (
            tipo.includes("inheritance") ||
            tipo.includes("generalization")
          ) etiqueta = "Generalización";
          else if (tipo.includes("realization")) etiqueta = "Realización";
          else if (tipo.includes("aggregation")) etiqueta = "Agregación";
          else if (tipo.includes("composition")) etiqueta = "Composición";

          nuevasAristas.push({
            id: `edge-${Date.now()}-${index}`,
            source: sourceId,
            target: targetId,
            type: "umlEdge",
            data: {
              label: etiqueta,
              fromMultiplicity: operacion.fromMultiplicity || "",
              toMultiplicity: operacion.toMultiplicity || "",
              fromRole: operacion.fromRole || "",
              toRole: operacion.toRole || "",
            },
          });

          break;
        }

        // ELIMINAR RELACIÓN
        case "eliminar_relacion": {
          nuevasAristas = nuevasAristas.filter(
            (arista) => arista.id !== operacion.edgeId
          );

          break;
        }

        default:
          console.warn("Operación IA no reconocida:", operacion.accion);
      }
    });

    // Cada clase nueva se ubica junto a la clase con la que se relaciona, sin encimarse
    const colocados = new Set();
    nodosCreados.forEach((idNuevo) => {
      if (!nuevosNodos.some((n) => n.id === idNuevo)) return; // la borró otra operación
      const fijos = nuevosNodos.filter(
        (n) => n.id !== idNuevo && (!nodosCreados.includes(n.id) || colocados.has(n.id))
      );
      const idsFijos = new Set(fijos.map((n) => n.id));
      const arista = nuevasAristas.find(
        (a) =>
          (a.source === idNuevo && idsFijos.has(a.target)) ||
          (a.target === idNuevo && idsFijos.has(a.source))
      );
      const idVecino = arista ? (arista.source === idNuevo ? arista.target : arista.source) : null;
      const vecino = idVecino ? fijos.find((n) => n.id === idVecino) : null;
      const posicion = posicionLibre(fijos, vecino);
      nuevosNodos = nuevosNodos.map((n) => (n.id === idNuevo ? { ...n, position: posicion } : n));
      colocados.add(idNuevo);
    });

    // Las relaciones nuevas se conectan por los lados que se miran
    nuevasAristas = asignarConexiones(nuevasAristas, nuevosNodos);

    // Las relaciones muchos a muchos creadas por la IA también llevan clase intermedia
    const completado = completarIntermedias(nuevosNodos, nuevasAristas);

    // Aplicamos los cambios al lienzo.
    setNodes(completado.nodes);
    setEdges(asignarConexiones(completado.edges, completado.nodes));

    if (avisos.length > 0) avisar(avisos.join("\n"));

    console.log("Operaciones ejecutadas:", operaciones);

    setPromptIA("");

  } catch (error) {
    console.error("Error al ejecutar instrucciones de IA:", error);

    avisar(
      error.message || "Hubo un problema al procesar la instrucción de IA.",
      "error",
    );

  } finally {
    setCargandoIA(false);
  }
};

  // Enviar una consulta al asistente compartido
  const manejarEnviarConsulta = async () => {
    if (!promptConsulta.trim() || cargandoConsulta) return;

    const contenido = promptConsulta.trim();

    setCargandoConsulta(true);
    setErrorConsulta("");

    try {
      const token = sessionStorage.getItem("token")

      const respuesta = await fetch(
        `${API_URL}/api/ia/chat/${id}/mensajes`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            content: contenido,
          }),
        },
      );

      const data = await respuesta.json();

      if (!respuesta.ok) {
        throw new Error(data.error || data.message || "No se pudo procesar la consulta");
      }

      // Incorporar pregunta y respuesta sin duplicarlas
      setMensajesConsulta((anteriores) => {
        const idsExistentes = new Set(
          anteriores.map((mensaje) => String(mensaje.id)),
        );

        const nuevos = [data.pregunta, data.respuesta].filter(
          (mensaje) => mensaje && !idsExistentes.has(String(mensaje.id)),
        );

        return [...anteriores, ...nuevos];
      });

      setPromptConsulta("");
    } catch (error) {
      console.error("Error al enviar consulta:", error);
      setErrorConsulta(error.message);
    } finally {
      setCargandoConsulta(false);
    }
  };

  // ==========================================
  // MANEJADOR DE IMÁGENES PARA LA IA
  // ==========================================
  const manejarGeneracionIAImagen = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setCargandoIA(true);
    const formData = new FormData();
    // CORRECCIÓN: Usamos 'imagen' para coincidir con el upload.single('imagen') del backend
    formData.append("imagen", file);

    try {
      const token = sessionStorage.getItem("token")
      // La URL ahora coincide con aiRoutes.js
      const respuesta = await fetch(
        `${API_URL}/api/ia/generar-imagen`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        },
      );

      const data = await respuesta.json().catch(() => ({}));

      if (!respuesta.ok)
        throw new Error(
          data.detalle || data.error || "Error en el servidor al procesar la imagen",
        );

      if (data.diagrama && Array.isArray(data.diagrama.clases)) {
        if (data.diagrama.clases.length === 0) {
          avisar("La IA no encontró clases en la imagen.");
          return;
        }

        // Si ya hay un diagrama se pregunta si reemplazarlo o agregar el de la foto al lado
        let reemplazar = nodes.length === 0;
        if (!reemplazar) {
          reemplazar = window.confirm(
            "¿Reemplazar el diagrama actual por el de la imagen?\n\nAceptar: reemplazar\nCancelar: agregarlo a la derecha del diagrama actual",
          );
        }
        const desplazamiento = reemplazar
          ? { x: 0, y: 0 }
          : {
              x: Math.max(...nodes.map((n) => n.position.x)) + 400,
              y: Math.min(...nodes.map((n) => n.position.y)),
            };

        const leido = diagramaDesdeImagen(data.diagrama, desplazamiento);
        const desdeImagen = {
          nodes: leido.nodes,
          edges: asignarConexiones(leido.edges, leido.nodes),
        };
        if (reemplazar) {
          setNodes(desdeImagen.nodes);
          setEdges(desdeImagen.edges);
          setNodoSeleccionado(null);
          setAristaSeleccionada(null);
        } else {
          setNodes((nds) => [...nds, ...desdeImagen.nodes]);
          setEdges((eds) => [...eds, ...desdeImagen.edges]);
        }
        setTimeout(() => reactFlowInstance?.fitView({ padding: 0.2 }), 100);
      }
    } catch (error) {
      console.error(error);
      avisar(
        `No se pudo procesar la imagen: ${error.message || "Intenta con una foto más clara."}`,
        "error",
      );
    } finally {
      setCargandoIA(false);
      event.target.value = null; // Reseteamos el input para permitir subir la misma foto otra vez
    }
  };

  // Atajos de teclado: Ctrl+S, Ctrl+Shift+S, Ctrl+Z y Ctrl+Y (o Ctrl+Shift+Z)
  const atajosRef = useRef(null);
  useEffect(() => {
    atajosRef.current = {
      guardar: handleGuardarDiagrama,
      guardarComo: handleGuardarComoDiagrama,
      deshacer,
      rehacer,
    };
  });
  useEffect(() => {
    const alPresionar = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || !atajosRef.current) return;
      const a = atajosRef.current;
      const tecla = e.key.toLowerCase();
      if (tecla === "s") {
        e.preventDefault();
        if (e.shiftKey) a.guardarComo();
        else a.guardar();
        return;
      }
      // Dentro de un campo de texto se deja el deshacer propio del navegador
      if (e.target.closest?.("input, textarea, [contenteditable='true']")) return;
      if (tecla === "z" && !e.shiftKey) {
        e.preventDefault();
        if (!a.deshacer()) avisar("No hay nada que deshacer");
      } else if (tecla === "y" || (tecla === "z" && e.shiftKey)) {
        e.preventDefault();
        if (!a.rehacer()) avisar("No hay nada que rehacer");
      }
    };
    window.addEventListener("keydown", alPresionar);
    return () => window.removeEventListener("keydown", alPresionar);
  }, []);

  return (
    <div className="h-screen flex flex-col bg-gray-100 overflow-hidden text-sm font-sans">
      <header className="bg-[#1e293b] text-white flex flex-wrap items-center px-2 md:px-4 py-2 gap-y-2 justify-between shrink-0 shadow-md relative z-40">
        <div className="flex flex-wrap items-center gap-2 md:gap-4">
          <button
            onClick={() => navigate("/salas")}
            className="hover:text-emerald-400 transition-colors flex items-center gap-1 text-sm font-medium"
          >
            <ArrowLeft className="w-4 h-4" /> Volver
          </button>
          <span className="text-gray-500 font-light">|</span>
          <span className="font-bold tracking-wider text-emerald-400 whitespace-nowrap">
            {id === "individual"
              ? "Modo Individual"
              : `Sala Colaborativa: ${id}`}
          </span>
          {id !== "individual" && (
            <div
              className="flex items-center gap-1"
              title={
                conectado
                  ? `Conectados: ${usuariosConectados.map((u) => u.nombre).join(", ")}`
                  : "Sin conexión en tiempo real"
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${conectado ? "bg-emerald-400" : "bg-red-500"}`}
              />
              <div className="flex -space-x-2">
                {usuariosConectados.slice(0, 5).map((u) => (
                  <span
                    key={u.id}
                    className="w-6 h-6 rounded-full bg-sky-600 border-2 border-[#1e293b] text-[10px] font-bold flex items-center justify-center uppercase"
                  >
                    {String(u.nombre || "?").slice(0, 2)}
                  </span>
                ))}
              </div>
              {usuariosConectados.length > 5 && (
                <span className="text-xs text-gray-300">
                  +{usuariosConectados.length - 5}
                </span>
              )}
            </div>
          )}
          <span className="text-gray-500 font-light">|</span>

          <nav className="flex flex-wrap items-center gap-0.5 text-sm" ref={menuRef}>
            <div className="relative">
              <button
                onClick={() => setMenuArchivoAbierto(!menuArchivoAbierto)}
                className={`px-3 py-1.5 rounded transition-colors ${menuArchivoAbierto ? "bg-emerald-700" : "hover:bg-slate-700"}`}
              >
                Archivo
              </button>
              {menuArchivoAbierto && (
                <div className="absolute top-full left-0 mt-1 w-52 bg-white border border-gray-200 shadow-xl rounded-md py-1 text-gray-800 z-50 font-normal">
                  <button
                    onClick={handleNuevoDiagrama}
                    className="w-full text-left px-4 py-1.5 hover:bg-gray-100 transition-colors"
                  >
                    Nuevo...
                  </button>
                  <button
                    onClick={handleAbrirClick}
                    className="w-full text-left px-4 py-1.5 hover:bg-gray-100 transition-colors"
                  >
                    Abrir...
                  </button>
                  <div className="border-t border-gray-200 my-1"></div>
                  <button
                    onClick={handleGuardarDiagrama}
                    className="w-full text-left px-4 py-1.5 hover:bg-emerald-50 text-emerald-900 font-semibold flex justify-between items-center transition-colors"
                  >
                    <span>Guardar</span>
                    <span className="text-xs text-gray-500 font-normal">
                      Ctrl+S
                    </span>
                  </button>
                  <button
                    onClick={handleGuardarComoDiagrama}
                    className="w-full text-left px-4 py-1.5 hover:bg-gray-100 flex justify-between items-center transition-colors"
                  >
                    <span>Guardar como</span>
                    <span className="text-xs text-gray-500 font-normal">
                      Ctrl+Shift+S
                    </span>
                  </button>
                </div>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleArchivoSeleccionado}
              style={{ display: "none" }}
              accept=".json"
            />

            <div className="flex flex-wrap items-center gap-2 md:ml-4">
              <div className="flex bg-slate-800 rounded-md p-0.5 border border-slate-700">
                <button
                  onClick={deshacer}
                  disabled={!puedeDeshacer}
                  className="p-1.5 rounded transition-colors text-gray-300 hover:text-white disabled:opacity-30 disabled:hover:text-gray-300"
                  title="Deshacer (Ctrl+Z)"
                  aria-label="Deshacer"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  onClick={rehacer}
                  disabled={!puedeRehacer}
                  className="p-1.5 rounded transition-colors text-gray-300 hover:text-white disabled:opacity-30 disabled:hover:text-gray-300"
                  title="Rehacer (Ctrl+Y)"
                  aria-label="Rehacer"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
              </div>
              <div className="flex bg-slate-800 rounded-md p-0.5 border border-slate-700 mr-2">
                <button
                  onClick={() =>
                    setMostrarPanelIzquierdo(!mostrarPanelIzquierdo)
                  }
                  className={`p-1.5 rounded transition-colors ${mostrarPanelIzquierdo ? "text-emerald-400 bg-slate-700" : "text-gray-400 hover:text-white"}`}
                  title="Panel Izquierdo"
                >
                  {mostrarPanelIzquierdo ? (
                    <PanelLeftClose className="w-4 h-4" />
                  ) : (
                    <PanelLeftOpen className="w-4 h-4" />
                  )}
                </button>
                <button
                  onClick={() => setMostrarPanelDerecho(!mostrarPanelDerecho)}
                  className={`p-1.5 rounded transition-colors ${mostrarPanelDerecho ? "text-emerald-400 bg-slate-700" : "text-gray-400 hover:text-white"}`}
                  title="Panel Derecho"
                >
                  {mostrarPanelDerecho ? (
                    <PanelRightClose className="w-4 h-4" />
                  ) : (
                    <PanelRightOpen className="w-4 h-4" />
                  )}
                </button>
              </div>

              <button
                onClick={handleImportarXMI}
                className="bg-slate-700 hover:bg-slate-600 text-gray-200 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 shadow border border-slate-600"
              >
                <Upload className="w-3.5 h-3.5" /> Importar XMI
              </button>

              <button
                onClick={handleExportarXMI}
                className="bg-slate-700 hover:bg-slate-600 text-gray-200 px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 shadow border border-slate-600"
              >
                <Download className="w-3.5 h-3.5" /> Exportar XMI
              </button>

              <button
                onClick={() => handleExportarProyecto("spring")}
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 shadow border border-emerald-500 ml-2"
              >
                <Code className="w-3.5 h-3.5" /> Exportar S_B
              </button>
              <button
                onClick={() => handleExportarProyecto("flutter")}
                title="Genera la app móvil Flutter que consume el backend"
                className="bg-sky-600 hover:bg-sky-500 text-white px-4 py-1.5 rounded-full text-xs font-semibold transition-colors flex items-center gap-2 shadow border border-sky-500 ml-2"
              >
                <Smartphone className="w-3.5 h-3.5" /> Exportar Flutter
              </button>
            </div>
          </nav>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden relative">
        {mostrarPanelIzquierdo && (
          <aside className="w-64 max-w-[85vw] bg-white border-r border-gray-300 flex flex-col shrink-0 overflow-y-auto absolute inset-y-0 left-0 z-30 md:relative md:z-10 shadow-sm animate-in slide-in-from-left duration-200">
            <div className="bg-emerald-800 text-white font-semibold p-2.5 text-xs flex items-center justify-between cursor-pointer">
              <span>UML 2.5 o superior</span>
              <ChevronDown className="w-4 h-4" />
            </div>
            <div className="p-4 grid grid-cols-2 gap-4 bg-white border-b border-gray-200">
              <div
                onDragStart={(e) => onDragStart(e, "umlClass")}
                onClick={() => agregarDesdePaleta("umlClass")}
                draggable
                className="border border-gray-400 h-14 flex flex-col cursor-grab active:cursor-grabbing hover:bg-blue-50 transition-colors shadow-sm bg-white"
              >
                <div className="bg-blue-50 h-5 border-b border-gray-400 font-bold text-[9px] flex items-center justify-center text-black">
                  Classname
                </div>
                <div className="flex-1 border-b border-gray-400"></div>
                <div className="flex-1"></div>
              </div>
              <div
                onDragStart={(e) => onDragStart(e, "umlInterface")}
                onClick={() => agregarDesdePaleta("umlInterface")}
                draggable
                className="border border-gray-400 h-14 flex flex-col cursor-grab active:cursor-grabbing hover:bg-blue-50 transition-colors shadow-sm bg-white"
              >
                <div className="bg-blue-50 h-6 border-b border-gray-400 text-[8px] flex flex-col items-center justify-center text-black leading-none">
                  <span className="italic">{"<<interface>>"}</span>
                  <span className="font-bold text-[9px] mt-0.5">Interface</span>
                </div>
                <div className="flex-1 border-b border-gray-400"></div>
                <div className="flex-1"></div>
              </div>
              <div
                onDragStart={(e) => onDragStart(e, "umlAbstract")}
                onClick={() => agregarDesdePaleta("umlAbstract")}
                draggable
                title="Clase abstracta"
                className="border border-gray-400 h-14 flex flex-col cursor-grab active:cursor-grabbing hover:bg-blue-50 transition-colors shadow-sm bg-white"
              >
                <div className="bg-blue-50 h-6 border-b border-gray-400 text-[8px] flex flex-col items-center justify-center text-black leading-none">
                  <span className="font-bold italic text-[9px]">Abstracta</span>
                  <span className="mt-0.5">{"{abstract}"}</span>
                </div>
                <div className="flex-1 border-b border-gray-400"></div>
                <div className="flex-1"></div>
              </div>
              <div
                onDragStart={(e) => onDragStart(e, "umlEnum")}
                onClick={() => agregarDesdePaleta("umlEnum")}
                draggable
                title="Enumeración"
                className="border border-gray-400 h-14 flex flex-col cursor-grab active:cursor-grabbing hover:bg-blue-50 transition-colors shadow-sm bg-white"
              >
                <div className="bg-blue-50 h-6 border-b border-gray-400 text-[8px] flex flex-col items-center justify-center text-black leading-none">
                  <span className="italic">{"<<enumeration>>"}</span>
                  <span className="font-bold text-[9px] mt-0.5">Enum</span>
                </div>
                <div className="flex-1 border-b border-gray-400"></div>
                <div className="flex-1"></div>
              </div>
            </div>
            <div className="bg-emerald-800 text-white font-semibold p-2.5 text-xs flex items-center justify-between cursor-pointer">
              <span>Relaciones</span>
              <ChevronDown className="w-4 h-4" />
            </div>
            <div className="p-3 bg-white flex flex-col gap-1 overflow-y-auto pb-6">
              <button
                onClick={() => setRelacionActiva("Asociación")}
                className={`flex items-center gap-4 p-2.5 rounded transition-colors text-left text-sm font-medium ${relacionActiva === "Asociación" ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : "text-gray-800 hover:bg-gray-100"}`}
              >
                <svg
                  width="40"
                  height="12"
                  viewBox="0 0 40 12"
                  className="overflow-visible"
                >
                  <line
                    x1="0"
                    y1="6"
                    x2="40"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>{" "}
                Asociación
              </button>
              <button
                onClick={() => setRelacionActiva("Dependencia")}
                className={`flex items-center gap-4 p-2.5 rounded transition-colors text-left text-sm font-medium ${relacionActiva === "Dependencia" ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : "text-gray-800 hover:bg-gray-100"}`}
              >
                <svg
                  width="40"
                  height="12"
                  viewBox="0 0 40 12"
                  className="overflow-visible"
                >
                  <line
                    x1="0"
                    y1="6"
                    x2="36"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                  <polyline
                    points="32,2 38,6 32,10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>{" "}
                Dependencia
              </button>
              <button
                onClick={() => setRelacionActiva("Generalización")}
                className={`flex items-center gap-4 p-2.5 rounded transition-colors text-left text-sm font-medium ${relacionActiva === "Generalización" ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : "text-gray-800 hover:bg-gray-100"}`}
              >
                <svg
                  width="40"
                  height="12"
                  viewBox="0 0 40 12"
                  className="overflow-visible"
                >
                  <line
                    x1="0"
                    y1="6"
                    x2="32"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <polygon
                    points="32,2 40,6 32,10"
                    fill="white"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>{" "}
                Generalización
              </button>
              <button
                onClick={() => setRelacionActiva("Realización")}
                className={`flex items-center gap-4 p-2.5 rounded transition-colors text-left text-sm font-medium ${relacionActiva === "Realización" ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : "text-gray-800 hover:bg-gray-100"}`}
              >
                <svg
                  width="40"
                  height="12"
                  viewBox="0 0 40 12"
                  className="overflow-visible"
                >
                  <line
                    x1="0"
                    y1="6"
                    x2="32"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                  <polygon
                    points="32,2 40,6 32,10"
                    fill="white"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>{" "}
                Realización
              </button>
              <button
                onClick={() => setRelacionActiva("Agregación")}
                className={`flex items-center gap-4 p-2.5 rounded transition-colors text-left text-sm font-medium ${relacionActiva === "Agregación" ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : "text-gray-800 hover:bg-gray-100"}`}
              >
                <svg
                  width="40"
                  height="12"
                  viewBox="0 0 40 12"
                  className="overflow-visible"
                >
                  <polygon
                    points="0,6 6,2 12,6 6,10"
                    fill="white"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <line
                    x1="12"
                    y1="6"
                    x2="40"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>{" "}
                Agregación
              </button>
              <button
                onClick={() => setRelacionActiva("Composición")}
                className={`flex items-center gap-4 p-2.5 rounded transition-colors text-left text-sm font-medium ${relacionActiva === "Composición" ? "bg-blue-100 text-blue-800 ring-1 ring-blue-400" : "text-gray-800 hover:bg-gray-100"}`}
              >
                <svg
                  width="40"
                  height="12"
                  viewBox="0 0 40 12"
                  className="overflow-visible"
                >
                  <polygon
                    points="0,6 6,2 12,6 6,10"
                    fill="currentColor"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <line
                    x1="12"
                    y1="6"
                    x2="40"
                    y2="6"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                </svg>{" "}
                Composición
              </button>
            </div>
          </aside>
        )}

        <section
          className="flex-1 bg-white relative overflow-hidden z-0"
          ref={reactFlowWrapper}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onEdgeUpdate={onEdgeUpdate}
            onInit={setReactFlowInstance}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onNodeClick={onNodeClick}
            onEdgeClick={onEdgeClick}
            onPaneClick={onPaneClick}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            panOnScroll={true}
            selectionOnDrag={!esTactil}
            fitView
          >
            <Background color="#d1d5db" gap={20} size={1} />
            <Controls />
            <MiniMap
              nodeColor="#1e293b"
              maskColor="rgba(200, 200, 200, 0.4)"
              className="border-2 border-gray-300 shadow-lg rounded-md overflow-hidden hidden md:block"
              style={{ width: 150, height: 100 }}
            />
          </ReactFlow>

          {nodes.length === 0 && !cargandoInicial && (
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-gray-400 font-medium text-center pointer-events-none">
              <p className="text-2xl mb-2 text-gray-300">Lienzo vacío</p>
              <p className="text-sm">
                Arrastra o toca una clase de la paleta, o genera con IA
              </p>
            </div>
          )}
        </section>

        {mostrarPanelDerecho && (
          <aside className="w-[320px] max-w-[90vw] bg-white border-l border-gray-300 flex flex-col shrink-0 shadow-sm absolute inset-y-0 right-0 z-30 md:relative md:z-10 animate-in slide-in-from-right duration-200">
            <div className="flex-1 overflow-y-auto p-4 flex flex-col">
              <h3 className="font-bold text-gray-800 text-sm mb-4 border-b border-gray-200 pb-2">
                Propiedades
              </h3>

              {nodoSeleccionado ? (
                <div className="flex flex-col gap-4 animate-in fade-in duration-200">
                  <div>
                    <label className="text-xs font-semibold text-gray-500 mb-1 block">
                      Nombre de Clase
                    </label>
                    <input
                      type="text"
                      value={nombreDeClase(nodoSeleccionado.data.label)}
                      onChange={(e) =>
                        actualizarNodo(nodoSeleccionado.id, {
                          label: armarEtiqueta(
                            e.target.value,
                            estereotipoDeClase(nodoSeleccionado.data.label),
                          ),
                        })
                      }
                      className="w-full border border-gray-300 rounded p-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Tipo
                    </label>
                    <select
                      value={estereotipoDeClase(nodoSeleccionado.data.label)}
                      onChange={(e) =>
                        actualizarNodo(nodoSeleccionado.id, {
                          label: armarEtiqueta(
                            nombreDeClase(nodoSeleccionado.data.label),
                            e.target.value,
                          ),
                        })
                      }
                      className="w-full border border-gray-300 rounded p-2 text-sm focus:border-blue-500 focus:outline-none bg-white"
                    >
                      {Object.entries(ESTEREOTIPOS).map(([clave, info]) => (
                        <option key={clave} value={clave}>
                          {info.texto}
                        </option>
                      ))}
                    </select>
                    {estereotipoDeClase(nodoSeleccionado.data.label) === "enum" && (
                      <p className="text-[11px] text-gray-500 mt-1">
                        En una enumeración cada atributo es un valor (por ejemplo PENDIENTE).
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-xs font-semibold text-gray-500">
                        Atributos
                      </label>
                      <button
                        onClick={() =>
                          actualizarNodo(nodoSeleccionado.id, {
                            atributos: [
                              ...(nodoSeleccionado.data.atributos || []),
                              "+ nuevoAtributo: String",
                            ],
                          })
                        }
                        className="text-blue-600 hover:text-blue-800 p-1 bg-blue-50 rounded"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {(nodoSeleccionado.data.atributos || []).map(
                        (attr, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={attr}
                              onChange={(e) => {
                                const arr = [
                                  ...nodoSeleccionado.data.atributos,
                                ];
                                arr[index] = e.target.value;
                                actualizarNodo(nodoSeleccionado.id, {
                                  atributos: arr,
                                });
                              }}
                              className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs font-mono focus:border-blue-500 outline-none"
                            />
                            <button
                              onClick={() => {
                                const arr =
                                  nodoSeleccionado.data.atributos.filter(
                                    (_, i) => i !== index,
                                  );
                                actualizarNodo(nodoSeleccionado.id, {
                                  atributos: arr,
                                });
                              }}
                              className="text-red-500 hover:bg-red-50 p-1 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ),
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-xs font-semibold text-gray-500">
                        Métodos
                      </label>
                      <button
                        onClick={() =>
                          actualizarNodo(nodoSeleccionado.id, {
                            metodos: [
                              ...(nodoSeleccionado.data.metodos || []),
                              "+ nuevoMetodo(): void",
                            ],
                          })
                        }
                        className="text-blue-600 hover:text-blue-800 p-1 bg-blue-50 rounded"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      {(nodoSeleccionado.data.metodos || []).map(
                        (met, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={met}
                              onChange={(e) => {
                                const arr = [...nodoSeleccionado.data.metodos];
                                arr[index] = e.target.value;
                                actualizarNodo(nodoSeleccionado.id, {
                                  metodos: arr,
                                });
                              }}
                              className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs font-mono focus:border-blue-500 outline-none"
                            />
                            <button
                              onClick={() => {
                                const arr =
                                  nodoSeleccionado.data.metodos.filter(
                                    (_, i) => i !== index,
                                  );
                                actualizarNodo(nodoSeleccionado.id, {
                                  metodos: arr,
                                });
                              }}
                              className="text-red-500 hover:bg-red-50 p-1 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ),
                      )}
                    </div>
                  </div>

                  <button
                    onClick={eliminarNodoSeleccionado}
                    className="mt-4 flex items-center justify-center gap-2 w-full py-2 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100 transition-colors font-medium text-xs"
                  >
                    <Trash2 className="w-4 h-4" /> Eliminar Clase
                  </button>
                </div>
              ) : aristaSeleccionada ? (
                <div className="flex flex-col gap-4 animate-in fade-in duration-200">
                  <div className="bg-blue-50 text-blue-800 p-3 rounded border border-blue-200 text-center font-bold text-xs uppercase">
                    {aristaSeleccionada.data?.label || "Relación"}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">
                      Tipo de relación
                    </label>
                    <select
                      value={aristaSeleccionada.data?.label || "Asociación"}
                      onChange={(e) =>
                        actualizarArista(aristaSeleccionada.id, {
                          label: e.target.value,
                        })
                      }
                      className="w-full border border-gray-300 rounded p-2 text-sm focus:border-blue-500 focus:outline-none bg-white"
                    >
                      {[
                        "Asociación",
                        "Agregación",
                        "Composición",
                        "Generalización",
                        "Realización",
                        "Dependencia",
                      ].map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  {["Asociación", "Agregación", "Composición"].includes(
                    aristaSeleccionada.data?.label || "Asociación",
                  ) && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Rol en el origen
                        </label>
                        <input
                          type="text"
                          value={aristaSeleccionada.data?.fromRole || ""}
                          placeholder="ej. jefe"
                          onChange={(e) =>
                            actualizarArista(aristaSeleccionada.id, {
                              fromRole: e.target.value,
                            })
                          }
                          className="w-full border border-gray-300 rounded p-2 text-sm focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">
                          Rol en el destino
                        </label>
                        <input
                          type="text"
                          value={aristaSeleccionada.data?.toRole || ""}
                          placeholder="ej. empleados"
                          onChange={(e) =>
                            actualizarArista(aristaSeleccionada.id, {
                              toRole: e.target.value,
                            })
                          }
                          className="w-full border border-gray-300 rounded p-2 text-sm focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-gray-500 text-center">
                    Para editar las multiplicidades, haz clic directamente en
                    los números sobre la línea en el lienzo.
                  </p>

                  <button
                    onClick={eliminarAristaSeleccionada}
                    className="mt-4 flex items-center justify-center gap-2 w-full py-2 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100 transition-colors font-medium text-xs"
                  >
                    <Trash2 className="w-4 h-4" /> Eliminar Relación
                  </button>
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center flex-col text-center px-6 opacity-60">
                  <div className="w-12 h-12 border-2 border-dashed border-gray-400 rounded-lg mb-3 flex items-center justify-center">
                    <span className="block w-6 h-1 bg-gray-400"></span>
                  </div>
                  <p className="text-xs text-gray-500">
                    Selecciona una clase o relación en el lienzo para editar sus
                    atributos, métodos o eliminarla.
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-gray-200 bg-gray-50 p-4">
              <div className="flex items-center gap-2 mb-3">
                <div className="w-2.5 h-2.5 rounded-full bg-orange-400"></div>
                <h3 className="font-bold text-gray-800 text-sm">
                  Asistente de IA
                </h3>
              </div>

              {/* PESTAÑAS DEL ASISTENTE */}
              <div className="flex gap-2 mb-3">
                <button
                  onClick={() => setPestanaIA("editar")}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    pestanaIA === "editar"
                      ? "bg-orange-100 text-orange-700 border border-orange-300"
                      : "bg-white text-gray-500 border border-gray-200"
                  }`}
                >
                  <span className="flex items-center justify-center gap-1">
                    ✏️ Editar diagrama
                  </span>
                </button>

                <button
                  onClick={() => setPestanaIA("consultar")}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
                    pestanaIA === "consultar"
                      ? "bg-blue-100 text-blue-700 border border-blue-300"
                      : "bg-white text-gray-500 border border-gray-200"
                  }`}
                >
                  <span className="flex items-center justify-center gap-1">
                    💬 Consultar
                  </span>
                </button>
              </div>

              {/* CONTENIDO SEGÚN LA PESTAÑA */}
              {pestanaIA === "editar" ? (
                <textarea
                  value={promptIA}
                  onChange={(e) => setPromptIA(e.target.value)}
                  className="w-full h-[120px] border border-gray-300 rounded-lg p-3 resize-none focus:border-orange-400 outline-none mb-3 bg-white text-sm text-gray-600 placeholder:text-gray-400"
                  placeholder="Ej: Agrega una clase Empresa y una clase Empleado..."
                />
              ) : (
                <div className="flex flex-col gap-2">
                  {/* HISTORIAL COMPARTIDO */}
                  <div className="h-[180px] overflow-y-auto bg-white border border-gray-200 rounded-lg p-3 space-y-3">
                    {cargandoHistorialConsulta && (
                      <p className="text-xs text-gray-400 text-center">
                        Cargando conversación...
                      </p>
                    )}

                    {!cargandoHistorialConsulta &&
                      mensajesConsulta.length === 0 && (
                        <p className="text-xs text-gray-400 text-center">
                          Todavía no hay consultas. ¡Sé el primero en preguntar!
                        </p>
                      )}

                    {mensajesConsulta.map((mensaje) => (
                      <div
                        key={mensaje.id}
                        className={`flex ${
                          mensaje.role === "user"
                            ? "justify-end"
                            : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-[95%] rounded-lg p-2 text-xs whitespace-pre-wrap ${
                            mensaje.role === "user"
                              ? "bg-blue-100 text-blue-900"
                              : "bg-gray-100 text-gray-800"
                          }`}
                        >
                          <p className="font-bold mb-1">
                            {mensaje.sender_name}
                          </p>

                          {mensaje.role === "assistant" ? (
                            <div className="text-sm text-gray-800 leading-relaxed break-words">
                              <ReactMarkdown
                                remarkPlugins={[remarkGfm]}
                                components={{
                                  h1: ({ children }) => (
                                    <h1 className="text-lg font-bold mt-3 mb-2">
                                      {children}
                                    </h1>
                                  ),
                                  h2: ({ children }) => (
                                    <h2 className="text-base font-bold mt-3 mb-2">
                                      {children}
                                    </h2>
                                  ),
                                  h3: ({ children }) => (
                                    <h3 className="font-bold mt-2 mb-1">
                                      {children}
                                    </h3>
                                  ),
                                  p: ({ children }) => (
                                    <p className="mb-2">{children}</p>
                                  ),
                                  ul: ({ children }) => (
                                    <ul className="list-disc pl-5 mb-2 space-y-1">
                                      {children}
                                    </ul>
                                  ),
                                  ol: ({ children }) => (
                                    <ol className="list-decimal pl-5 mb-2 space-y-1">
                                      {children}
                                    </ol>
                                  ),
                                  table: ({ children }) => (
                                    <div className="overflow-x-auto my-3">
                                      <table className="w-full text-xs border-collapse">
                                        {children}
                                      </table>
                                    </div>
                                  ),
                                  th: ({ children }) => (
                                    <th className="border border-gray-300 bg-gray-100 p-2 text-left font-bold">
                                      {children}
                                    </th>
                                  ),
                                  td: ({ children }) => (
                                    <td className="border border-gray-300 p-2">
                                      {children}
                                    </td>
                                  ),
                                  code: ({ children, className }) => (
                                    <code
                                      className={
                                        className
                                          ? "text-gray-800 font-mono"
                                          : "bg-gray-200 text-gray-800 rounded px-1 py-0.5 text-xs font-mono"
                                      }
                                    >
                                      {children}
                                    </code>
                                  ),
                                  pre: ({ children }) => (
                                    <pre className="bg-gray-100 text-gray-800 border border-gray-300 rounded-lg p-3 my-2 max-w-full overflow-x-auto overflow-y-auto max-h-[250px] text-xs leading-relaxed">
                                      {children}
                                    </pre>
                                  ),
                                  blockquote: ({ children }) => (
                                    <blockquote className="border-l-4 border-blue-400 pl-3 my-2 text-gray-600">
                                      {children}
                                    </blockquote>
                                  ),
                                }}
                              >
                                {mensaje.content}
                              </ReactMarkdown>
                            </div>
                          ) : (
                            <p className="text-sm whitespace-pre-wrap">
                              {mensaje.content}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}

                    {cargandoConsulta && (
                      <p className="text-xs text-blue-500">
                        El asistente está respondiendo...
                      </p>
                    )}

                    <div ref={consultaEndRef} />
                  </div>

                  {errorConsulta && (
                    <p className="text-xs text-red-500">{errorConsulta}</p>
                  )}

                  <textarea
                    value={promptConsulta}
                    onChange={(e) => setPromptConsulta(e.target.value)}
                    className="w-full h-[90px] border border-gray-300 rounded-lg p-3 resize-none focus:border-blue-400 outline-none bg-white text-sm text-gray-600"
                    placeholder="Escribe una pregunta sobre UML o tu diagrama..."
                  />
                </div>
              )}

              {/* INPUT INVISIBLE PARA LA CÁMARA */}
              <input
                type="file"
                ref={cameraInputRef}
                accept="image/*"
                capture="environment"
                style={{ display: "none" }}
                onChange={manejarGeneracionIAImagen}
              />

              <div className="flex gap-2">
                <button
                  onClick={manejarVoz}
                  title="Dictar por voz"
                  className={`w-10 h-10 border rounded flex items-center justify-center transition-colors ${
                    escuchando
                      ? "bg-red-100 border-red-400 text-red-600 animate-pulse"
                      : "bg-white border-gray-300 text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  <Mic className="w-5 h-5" />
                </button>

                {/* BOTÓN VINCULADO AL INPUT DE LA CÁMARA */}
                <button
                  onClick={() => cameraInputRef.current.click()}
                  className="w-10 h-10 bg-white border border-gray-300 rounded flex items-center justify-center hover:bg-gray-100 text-gray-600 transition-colors"
                  title="Subir foto o usar cámara"
                >
                  <Camera className="w-5 h-5" />
                </button>

                <button
                  onClick={
                    pestanaIA === "editar"
                      ? manejarGeneracionIA
                      : manejarEnviarConsulta
                  }
                  disabled={
                    pestanaIA === "editar"
                      ? cargandoIA || !promptIA.trim()
                      : cargandoConsulta || !promptConsulta.trim()
                  }
                  className={`flex-1 text-white rounded flex items-center justify-center gap-2 font-bold transition-colors ${cargandoIA ? "bg-orange-300 cursor-not-allowed" : "bg-[#ffb067] hover:bg-orange-400"}`}
                >
                  <Send className="w-4 h-4" />
                  {pestanaIA === "editar"
                    ? cargandoIA
                      ? "Generando..."
                      : "Generar"
                    : cargandoConsulta
                      ? "Consultando..."
                      : "Enviar consulta"}
                </button>
              </div>
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
