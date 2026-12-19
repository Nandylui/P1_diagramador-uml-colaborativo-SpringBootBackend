// src/components/diagrama/ElementosUML.jsx
// Elementos que React Flow dibuja en la pizarra: la clase UML (nodo),
// la línea punteada de la clase asociativa y las relaciones UML (aristas).
import {
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getStraightPath,
  useReactFlow,
  useNodes,
  useEdges,
} from "reactflow";
import {
  buscarEnlace,
  crearIntermedia,
  esMuchosAMuchos,
  nombreDeClase,
  estereotipoDeClase,
} from "../../utils/intermedias";
import { puntoMedioRelacion } from "../../utils/conexiones";

// ==========================================
// COMPONENTE: CLASE UML
// ==========================================
const UmlClassNode = ({ data, selected }) => {
  const estereotipo = estereotipoDeClase(data.label);
  const nombre = nombreDeClase(data.label);
  return (
    <div
      className={`bg-white border-2 shadow-md font-sans text-sm min-w-[200px] rounded-sm relative group ${selected ? "border-blue-500 shadow-blue-200 shadow-lg" : "border-gray-800"}`}
    >
      <div
        className={`border-b-2 font-bold text-center py-2 px-3 text-black ${selected ? "bg-blue-100 border-blue-500" : "bg-blue-50 border-gray-800"}`}
      >
        {estereotipo === "interface" && (
          <div className="text-[11px] font-normal italic">«interface»</div>
        )}
        {estereotipo === "enum" && (
          <div className="text-[11px] font-normal italic">«enumeration»</div>
        )}
        <div className={estereotipo === "abstract" || estereotipo === "interface" ? "italic" : ""}>
          {nombre}
        </div>
        {estereotipo === "abstract" && (
          <div className="text-[10px] font-normal">{"{abstract}"}</div>
        )}
      </div>
      <div
        className={`border-b-2 p-3 min-h-[40px] text-gray-700 font-mono text-xs ${selected ? "border-blue-500" : "border-gray-800"}`}
      >
        {data.atributos && data.atributos.length > 0 ? (
          data.atributos.map((attr, i) => <div key={i}>{attr}</div>)
        ) : (
          <div className="text-transparent">_</div>
        )}
      </div>
      <div className="p-3 min-h-[40px] text-gray-700 font-mono text-xs">
        {data.metodos && data.metodos.length > 0 ? (
          data.metodos.map((met, i) => <div key={i}>{met}</div>)
        ) : (
          <div className="text-transparent">_</div>
        )}
      </div>

      <Handle
        type="target"
        position={Position.Top}
        id="t-t-1"
        style={{ left: "25%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="t-s-1"
        style={{ left: "25%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="t-t-2"
        style={{ left: "50%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="t-s-2"
        style={{ left: "50%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Top}
        id="t-t-3"
        style={{ left: "75%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Top}
        id="t-s-3"
        style={{ left: "75%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />

      <Handle
        type="target"
        position={Position.Bottom}
        id="b-t-1"
        style={{ left: "25%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b-s-1"
        style={{ left: "25%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="b-t-2"
        style={{ left: "50%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b-s-2"
        style={{ left: "50%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Bottom}
        id="b-t-3"
        style={{ left: "75%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Bottom}
        id="b-s-3"
        style={{ left: "75%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />

      <Handle
        type="target"
        position={Position.Left}
        id="l-t-1"
        style={{ top: "25%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="l-s-1"
        style={{ top: "25%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="l-t-2"
        style={{ top: "50%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="l-s-2"
        style={{ top: "50%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="l-t-3"
        style={{ top: "75%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Left}
        id="l-s-3"
        style={{ top: "75%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />

      <Handle
        type="target"
        position={Position.Right}
        id="r-t-1"
        style={{ top: "25%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="r-s-1"
        style={{ top: "25%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="r-t-2"
        style={{ top: "50%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="r-s-2"
        style={{ top: "50%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
      <Handle
        type="target"
        position={Position.Right}
        id="r-t-3"
        style={{ top: "75%" }}
        className="w-2.5 h-2.5 !bg-gray-800 opacity-0 group-hover:opacity-100 transition-opacity"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="r-s-3"
        style={{ top: "75%" }}
        className="w-2.5 h-2.5 !bg-transparent !border-none"
      />
    </div>
  );
};

// ==========================================
// COMPONENTES: RELACIONES UML
// ==========================================
const AssociativeLinkEdge = ({ sourceX, sourceY, data }) => {
  const nodes = useNodes();
  const edges = useEdges();
  const origSource = nodes.find((n) => n.id === data?.originalSource);
  const origTarget = nodes.find((n) => n.id === data?.originalTarget);

  let targetX = sourceX;
  let targetY = sourceY + 100;

  if (origSource && origTarget) {
    const sX = origSource.position.x;
    const sY = origSource.position.y;
    const tX = origTarget.position.x;
    const tY = origTarget.position.y;
    const wS = origSource.width || 200;
    const hS = origSource.height || 120;
    const wT = origTarget.width || 200;
    const hT = origTarget.height || 120;

    targetX = (sX + wS / 2 + tX + wT / 2) / 2;
    targetY = (sY + hS / 2 + tY + hT / 2) / 2;

    // Centro real de la línea de la relación (según sus puntos de conexión)
    const relacion =
      edges.find((e) => e.id === data?.asociacionId) ||
      edges.find(
        (e) =>
          e.type !== "associativeLink" &&
          e.source === data?.originalSource &&
          e.target === data?.originalTarget,
      );
    const medio = relacion ? puntoMedioRelacion(relacion, nodes) : null;
    if (medio) {
      targetX = medio.x;
      targetY = medio.y;
    }
  }

  const [edgePath] = getStraightPath({ sourceX, sourceY, targetX, targetY });
  return (
    <BaseEdge
      path={edgePath}
      style={{ stroke: "#6b7280", strokeWidth: 2, strokeDasharray: "6,4" }}
    />
  );
};

const CustomUMLEdge = ({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}) => {
  const { setEdges, setNodes, getNodes, getEdges } = useReactFlow();
  const type = data?.label || "Asociación";

  const angle = Math.atan2(targetY - sourceY, targetX - sourceX);
  const isDashed = type === "Dependencia" || type === "Realización";
  const showMultiplicity = ["Asociación", "Agregación", "Composición"].includes(
    type,
  );

  let lineStartX = sourceX;
  let lineStartY = sourceY;
  let lineEndX = targetX;
  let lineEndY = targetY;

  if (type === "Agregación" || type === "Composición") {
    lineStartX = sourceX + Math.cos(angle) * 20;
    lineStartY = sourceY + Math.sin(angle) * 20;
  } else if (
    type === "Generalización" ||
    type === "Realización" ||
    type === "Dependencia"
  ) {
    lineEndX = targetX - Math.cos(angle) * 16;
    lineEndY = targetY - Math.sin(angle) * 16;
  }

  const [edgePath, labelX, labelY] = getStraightPath({
    sourceX: lineStartX,
    sourceY: lineStartY,
    targetX: lineEndX,
    targetY: lineEndY,
  });

  const renderSymbols = () => {
    const strokeColor = selected ? "#3b82f6" : "#1f2937";
    if (type === "Generalización" || type === "Realización") {
      const t1X = targetX - Math.cos(angle - Math.PI / 6) * 16;
      const t1Y = targetY - Math.sin(angle - Math.PI / 6) * 16;
      const t2X = targetX - Math.cos(angle + Math.PI / 6) * 16;
      const t2Y = targetY - Math.sin(angle + Math.PI / 6) * 16;
      return (
        <polygon
          points={`${targetX},${targetY} ${t1X},${t1Y} ${t2X},${t2Y}`}
          fill="white"
          stroke={strokeColor}
          strokeWidth="1.5"
        />
      );
    }
    if (type === "Agregación" || type === "Composición") {
      const endX = sourceX + Math.cos(angle) * 20;
      const endY = sourceY + Math.sin(angle) * 20;
      const midX = sourceX + Math.cos(angle) * 10;
      const midY = sourceY + Math.sin(angle) * 10;
      const w1X = midX + Math.cos(angle + Math.PI / 2) * 8;
      const w1Y = midY + Math.sin(angle + Math.PI / 2) * 8;
      const w2X = midX - Math.cos(angle + Math.PI / 2) * 8;
      const w2Y = midY - Math.sin(angle + Math.PI / 2) * 8;
      return (
        <polygon
          points={`${sourceX},${sourceY} ${w1X},${w1Y} ${endX},${endY} ${w2X},${w2Y}`}
          fill={type === "Composición" ? strokeColor : "white"}
          stroke={strokeColor}
          strokeWidth="1.5"
        />
      );
    }
    if (type === "Dependencia") {
      const a1X = targetX - Math.cos(angle - Math.PI / 7) * 12;
      const a1Y = targetY - Math.sin(angle - Math.PI / 7) * 12;
      const a2X = targetX - Math.cos(angle + Math.PI / 7) * 12;
      const a2Y = targetY - Math.sin(angle + Math.PI / 7) * 12;
      return (
        <g>
          <line
            x1={a1X}
            y1={a1Y}
            x2={targetX}
            y2={targetY}
            stroke={strokeColor}
            strokeWidth="1.5"
          />
          <line
            x1={a2X}
            y1={a2Y}
            x2={targetX}
            y2={targetY}
            stroke={strokeColor}
            strokeWidth="1.5"
          />
        </g>
      );
    }
    return null;
  };

  // Si la relación queda muchos a muchos se crea su clase intermedia (una sola vez)
  const actualizarMultiplicidad = (tipo, valor) => {
    const nuevosEdges = getEdges().map((e) =>
      e.id === id
        ? { ...e, data: { ...e.data, [`${tipo}Multiplicity`]: valor } }
        : e,
    );
    const edgeActual = nuevosEdges.find((e) => e.id === id);
    const creada =
      edgeActual &&
      esMuchosAMuchos(edgeActual) &&
      !buscarEnlace(nuevosEdges, edgeActual)
        ? crearIntermedia(edgeActual, getNodes())
        : null;

    if (creada) {
      setNodes((nds) => [...nds, creada.nodo]);
      setEdges([...nuevosEdges, creada.enlace]);
    } else {
      setEdges(nuevosEdges);
    }
  };

  const perpAngle = angle - Math.PI / 2;
  const offsetX = Math.cos(perpAngle) * 15;
  const offsetY = Math.sin(perpAngle) * 15;

  return (
    <>
      <BaseEdge
        path={edgePath}
        style={{
          stroke: selected ? "#3b82f6" : "#1f2937",
          strokeWidth: selected ? 2.5 : 1.5,
          strokeDasharray: isDashed ? "6,4" : "none",
        }}
      />
      {renderSymbols()}
      <EdgeLabelRenderer>
        {data?.label && type !== "Clase Asociativa" && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: "all",
            }}
            className={`nodrag nopan bg-white px-2 py-0.5 text-[10px] uppercase font-bold border rounded shadow-sm ${selected ? "border-blue-500 text-blue-600" : "border-blue-200 text-blue-700"}`}
          >
            {data.label}
          </div>
        )}
        {showMultiplicity && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${sourceX + Math.cos(angle) * 30 + offsetX}px,${sourceY + Math.sin(angle) * 30 + offsetY}px)`,
              pointerEvents: "all",
            }}
          >
            <input
              value={data?.fromMultiplicity || ""}
              onChange={(e) => actualizarMultiplicidad("from", e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              className="w-12 text-center text-xs font-bold text-gray-800 bg-white/80 hover:bg-white border border-transparent hover:border-gray-400 focus:border-blue-500 focus:outline-none rounded shadow-sm"
              placeholder="1"
            />
          </div>
        )}
        {showMultiplicity && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${targetX - Math.cos(angle) * 30 + offsetX}px,${targetY - Math.sin(angle) * 30 + offsetY}px)`,
              pointerEvents: "all",
            }}
          >
            <input
              value={data?.toMultiplicity || ""}
              onChange={(e) => actualizarMultiplicidad("to", e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              className="w-12 text-center text-xs font-bold text-gray-800 bg-white/80 hover:bg-white border border-transparent hover:border-gray-400 focus:border-blue-500 focus:outline-none rounded shadow-sm"
              placeholder="0..*"
            />
          </div>
        )}
        {/* Roles de la asociación (se editan en el panel de propiedades) */}
        {showMultiplicity && data?.fromRole && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${sourceX + Math.cos(angle) * 80 + offsetX}px,${sourceY + Math.sin(angle) * 80 + offsetY}px)`,
            }}
            className="text-[10px] italic text-gray-700 bg-white/80 px-1 rounded"
          >
            {data.fromRole}
          </div>
        )}
        {showMultiplicity && data?.toRole && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${targetX - Math.cos(angle) * 80 + offsetX}px,${targetY - Math.sin(angle) * 80 + offsetY}px)`,
            }}
            className="text-[10px] italic text-gray-700 bg-white/80 px-1 rounded"
          >
            {data.toRole}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
};

export { UmlClassNode, AssociativeLinkEdge, CustomUMLEdge };
