// Converts files saved by earlier versions of Rail Gauging Kit (keys and values in Spanish) to the current format (English): gauge collections
// (`.gauge.json`, schema 1 to 2), track parameter collections (`.track.json`, schema 4 to 5) and infrastructure projects (`.infra.json`, schema 1 or 2 to 3:
// they used to carry only the name of their track parameters, which are taken from `defaultdata/default.track.json`).
// The original is not touched: the result goes next to it, with `.migrated` before the extension.
//
//   node scripts/migrate-files.mjs my-gauges.gauge.json my-parameters.track.json my-project.infra.json
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Old key to new key. */
const KEYS = {
  "arbol": "tree",
  "combinacion_efectos": "effects_combination",
  "criterio": "criterion",
  "datos": "data",
  "descripcion": "description",
  "desplazamiento_via_manual": "manual_track_displacement",
  "expresion_oscilaciones": "oscillations_expression",
  "exterior": "outside",
  "filas": "rows",
  "galibo_partes_altas": "upper_parts_gauge",
  "galibo_partes_bajas": "lower_parts_gauge",
  "galibos": "gauges",
  "grupo_parametros_via": "track_parameter_group",
  "grupos": "groups",
  "hasta": "up_to",
  "incluido": "included",
  "inferior": "lower",
  "insuficiencia_peralte": "cant_deficiency",
  "interior": "inside",
  "json_no_valido": "invalid_json",
  "k_pantografo": "pantograph_k",
  "limites": "limits",
  "limites_hcr": "hcr_limits",
  "metodo": "method",
  "mismos_datos_que": "same_data_as",
  "mismos_salientes_que": "same_projections_as",
  "mismos_salientes_verticales_que": "same_vertical_projections_as",
  "nombre": "name",
  "obstaculos_solidarios": "attached_obstacles",
  "otros_altos": "other_upper",
  "otros_bajos": "other_lower",
  "pantografo": "pantograph",
  "parametros": "parameters",
  "peralte": "cant",
  "puntos": "points",
  "radio_horizontal": "horizontal_radius",
  "radio_vertical": "vertical_radius",
  "ramas": "branches",
  "reglas": "rules",
  "salientes": "projections",
  "salientes_verticales": "vertical_projections",
  "secciones": "sections",
  "seguridad": "safety",
  "sobreancho": "track_gauge_widening",
  "superior": "upper",
  "tablas": "tables",
  "tipo": "type",
  "tipo_via": "track_type",
  "tramificaciones": "branchings",
  "tramos": "segments",
  "valor": "value",
  "valores": "values",
  "velocidad": "speed",
  "version_esquema": "schema_version",
  "version_no_admitida": "version_unsupported"
};

/** Old value to new value, only for the fields that hold a fixed list of values (`ENUM_KEYS`). */
const VALUES = {
  "balasto_bueno": "ballast_good",
  "balasto_mal": "ballast_poor",
  "exterior": "outside",
  "insuficiencia_peralte": "cant_deficiency",
  "interior": "inside",
  "lado": "side",
  "limite": "limit",
  "nombre": "name",
  "partes_altas": "upper_parts",
  "partes_bajas": "lower_parts",
  "peralte": "cant",
  "radio_horizontal": "horizontal_radius",
  "radio_vertical": "vertical_radius",
  "sin_balasto": "no_ballast",
  "sin_combinacion": "no_combination",
  "tipo_via": "track_type",
  "velocidad": "speed",
  "verificacion": "verification",
  "angulo": "angle",
  "pantografo": "pantograph"
};

/** The fields whose values are identifiers from a fixed list (types, methods, criteria...). The names and descriptions that the user wrote are never translated. */
const ENUM_KEYS = new Set(['tipo', 'metodo', 'combinacion_efectos', 'expresion_oscilaciones', 'tipo_via', 'criterio', 'valores']);

/** The extension of each kind of file, with the schema version it comes from and the one it goes to. */
export const KINDS = {
  gauge: { extension: '.gauge.json', from: 1, to: 2 },
  track: { extension: '.track.json', from: 4, to: 5 },
  infrastructure: { extension: '.infra.json', from: 1, to: 3 },
};

const convertValue = (value) => (typeof value === 'string' ? (VALUES[value] ?? value) : value);

function convert(node, key) {
  if (Array.isArray(node)) return node.map((x) => convert(x, key));
  if (node !== null && typeof node === 'object') return Object.fromEntries(Object.entries(node).map(([k, v]) => [KEYS[k] ?? k, convert(v, k)]));
  return ENUM_KEYS.has(key) ? convertValue(node) : node;
}

/** An infrastructure project with the copy of its track parameters in place of their name. It throws if the default collection does not have them. */
function withTrackParameters({ track_parameter_group: name, ...project }) {
  const collection = JSON.parse(readFileSync(new URL('../defaultdata/default.track.json', import.meta.url), 'utf8'));
  const track_parameters = collection.groups.find((g) => g.name === name);
  if (!track_parameters) throw new Error(`the track parameters "${name}" are not in defaultdata/default.track.json`);
  return { ...project, schema_version: KINDS.infrastructure.to, track_parameters };
}

/** Converts the parsed contents of an old file of the given kind (`gauge`, `track` or `infrastructure`). Throws if the schema version is not the one it expects. */
export function migrate(json, kind) {
  const { from, to } = KINDS[kind];
  if (kind === 'infrastructure' && json.schema_version === 2) return withTrackParameters(json);
  if (json.version_esquema !== from) throw new Error(`schema version ${json.version_esquema} (expected ${from})`);
  const result = convert(json, '');
  result.schema_version = to;
  return kind === 'infrastructure' ? withTrackParameters(result) : result;
}

/** The kind of file by its name, or undefined. */
export function kindOf(path) {
  return Object.keys(KINDS).find((k) => path.toLowerCase().endsWith(KINDS[k].extension));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = process.argv.slice(2);
  if (paths.length === 0) console.error('Usage: node scripts/migrate-files.mjs <file> [<file>...]');
  for (const path of paths) {
    const kind = kindOf(path);
    if (!kind) {
      console.error(`${path}: not a .gauge.json, .track.json or .infra.json file`);
      continue;
    }
    try {
      const result = migrate(JSON.parse(readFileSync(path, 'utf8')), kind);
      const out = path.slice(0, -KINDS[kind].extension.length) + '.migrated' + KINDS[kind].extension;
      writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
      console.log(`${path} -> ${out}`);
    } catch (e) {
      console.error(`${path}: ${e.message}`);
    }
  }
}
