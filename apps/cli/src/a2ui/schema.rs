use crate::runtime::chat::a2ui::{A2uiProtocolError, BASIC_CATALOG_ID, PALLY_CARD_CATALOG_ID};
use jsonschema::{Draft, JSONSchema};
use serde_json::{json, Map, Value};
use std::sync::OnceLock;

const COMMON_TYPES_URL: &str = "https://a2ui.org/specification/v1_0/common_types.json";
const BASIC_COMMON_TYPES_URL: &str =
    "https://a2ui.org/specification/v1_0/catalogs/basic/common_types.json";
const GENERIC_CATALOG_URL: &str = "https://a2ui.org/specification/v1_0/catalog.json";

pub struct A2uiSchema {
    agent_to_renderer: JSONSchema,
    renderer_to_agent: JSONSchema,
    catalog_definition: JSONSchema,
    basic_catalog: Value,
    merged_catalog: Value,
}

static SCHEMA: OnceLock<std::result::Result<A2uiSchema, String>> = OnceLock::new();

pub fn get() -> std::result::Result<&'static A2uiSchema, A2uiProtocolError> {
    match SCHEMA.get_or_init(A2uiSchema::build) {
        Ok(schema) => Ok(schema),
        Err(error) => Err(A2uiProtocolError::new(
            "SCHEMA_UNAVAILABLE",
            format!("A2UI 1.0 validator initialization failed closed: {error}"),
        )),
    }
}

impl A2uiSchema {
    fn build() -> std::result::Result<Self, String> {
        let agent_schema = parse(include_str!("spec/v1_0/json/agent_to_renderer.json"))?;
        let renderer_schema = parse(include_str!("spec/v1_0/json/renderer_to_agent.json"))?;
        let common_types = parse(include_str!("spec/v1_0/json/common_types.json"))?;
        let catalog_schema = parse(include_str!("spec/v1_0/json/catalog_definition.json"))?;
        let basic_catalog = parse(include_str!("spec/v1_0/catalogs/basic/v1/catalog.json"))?;

        let catalog_definition = compile(
            &catalog_schema,
            &[
                (COMMON_TYPES_URL, common_types.clone()),
                (BASIC_COMMON_TYPES_URL, common_types.clone()),
            ],
        )?;
        if let Err(errors) = catalog_definition.validate(&basic_catalog) {
            let details = errors
                .take(5)
                .map(|error| format!("{}: {error}", error.instance_path))
                .collect::<Vec<_>>()
                .join("; ");
            return Err(format!(
                "vendored Basic Catalog failed official schema: {details}"
            ));
        }

        let mut merged_catalog = basic_catalog.clone();
        if let Some(components) = merged_catalog
            .get_mut("components")
            .and_then(Value::as_object_mut)
        {
            for (name, def) in pally_card_components() {
                components.insert(name, def);
            }
        }
        if let Err(errors) = catalog_definition.validate(&merged_catalog) {
            let details = errors
                .take(5)
                .map(|error| format!("{}: {error}", error.instance_path))
                .collect::<Vec<_>>()
                .join("; ");
            return Err(format!(
                "Pally Card Catalog failed official schema: {details}"
            ));
        }

        let generic_catalog =
            catalog_document_with_refs(merged_catalog.clone(), GENERIC_CATALOG_URL)?;
        let basic_catalog_document =
            catalog_document_with_refs(merged_catalog.clone(), BASIC_CATALOG_ID)?;
        let pally_catalog_document =
            catalog_document_with_refs(merged_catalog.clone(), PALLY_CARD_CATALOG_ID)?;
        let docs = [
            (COMMON_TYPES_URL, common_types.clone()),
            (BASIC_COMMON_TYPES_URL, common_types),
            (GENERIC_CATALOG_URL, generic_catalog),
            (BASIC_CATALOG_ID, basic_catalog_document),
            (PALLY_CARD_CATALOG_ID, pally_catalog_document),
        ];
        let agent_to_renderer = compile(&agent_schema, &docs)?;
        let renderer_to_agent = compile(&renderer_schema, &docs)?;

        Ok(Self {
            agent_to_renderer,
            renderer_to_agent,
            catalog_definition,
            basic_catalog,
            merged_catalog,
        })
    }

    pub fn validate_agent_to_renderer(
        &self,
        value: &Value,
    ) -> std::result::Result<(), A2uiProtocolError> {
        self.validate(&self.agent_to_renderer, value, "INVALID_AGENT_ENVELOPE")
    }

    pub fn validate_renderer_to_agent(
        &self,
        value: &Value,
    ) -> std::result::Result<(), A2uiProtocolError> {
        self.validate(&self.renderer_to_agent, value, "INVALID_RENDERER_EVENT")
    }

    pub fn validate_catalog(&self, value: &Value) -> std::result::Result<(), A2uiProtocolError> {
        self.validate(&self.catalog_definition, value, "INVALID_CATALOG")
    }

    pub fn basic_catalog(&self) -> &Value {
        &self.basic_catalog
    }

    pub fn basic_function(&self, name: &str) -> Option<&Value> {
        self.basic_catalog.get("functions")?.get(name)
    }

    pub fn basic_component(&self, name: &str) -> Option<&Value> {
        self.merged_catalog.get("components")?.get(name)
    }

    fn validate(
        &self,
        schema: &JSONSchema,
        value: &Value,
        code: &str,
    ) -> std::result::Result<(), A2uiProtocolError> {
        match schema.validate(value) {
            Ok(()) => Ok(()),
            Err(errors) => {
                let details = errors
                    .take(5)
                    .map(|error| format!("{}: {error}", error.instance_path))
                    .collect::<Vec<_>>()
                    .join("; ");
                Err(A2uiProtocolError::new(
                    code,
                    format!("官方 A2UI v1.0 JSON Schema 校验失败：{details}"),
                ))
            }
        }
    }
}

fn parse(source: &str) -> std::result::Result<Value, String> {
    serde_json::from_str(source).map_err(|error| error.to_string())
}

fn compile(root: &Value, documents: &[(&str, Value)]) -> std::result::Result<JSONSchema, String> {
    let mut options = JSONSchema::options();
    options.with_draft(Draft::Draft202012);
    for (uri, document) in documents {
        options.with_document((*uri).to_string(), document.clone());
    }
    options.compile(root).map_err(|error| error.to_string())
}

fn catalog_document_with_refs(
    mut catalog: Value,
    document_id: &str,
) -> std::result::Result<Value, String> {
    let object = catalog
        .as_object_mut()
        .ok_or_else(|| "Basic Catalog root must be an object".to_string())?;
    object.insert("$id".into(), Value::String(document_id.to_string()));

    let component_names = object
        .get("components")
        .and_then(Value::as_object)
        .ok_or_else(|| "Basic Catalog components must be an object".to_string())?
        .keys()
        .cloned()
        .collect::<Vec<_>>();
    let function_names = object
        .get("functions")
        .and_then(Value::as_object)
        .ok_or_else(|| "Basic Catalog functions must be an object".to_string())?
        .keys()
        .cloned()
        .collect::<Vec<_>>();

    let component_refs = component_names
        .iter()
        .map(|name| json!({"$ref": format!("#/components/{}", pointer_escape(name))}))
        .collect::<Vec<_>>();
    let function_refs = function_names
        .iter()
        .map(|name| json!({"$ref": format!("#/functions/{}", pointer_escape(name))}))
        .collect::<Vec<_>>();

    let defs = object
        .entry("$defs")
        .or_insert_with(|| json!({}))
        .as_object_mut()
        .ok_or_else(|| "Basic Catalog $defs must be an object".to_string())?;
    defs.insert("anyComponent".into(), json!({"oneOf": component_refs}));
    defs.insert("anyFunction".into(), json!({"oneOf": function_refs}));
    Ok(catalog)
}

fn pointer_escape(value: &str) -> String {
    value.replace('~', "~0").replace('/', "~1")
}

/// Pally Card Catalog 的 6 大动态数据卡片原型 JSON Schema 定义，
/// 与 `shared/ui/src/a2ui/protocol.ts` 保持字段白名单与必填项一致。
fn pally_card_components() -> Map<String, Value> {
    let widget_size = json!({
        "type": "string",
        "enum": ["small", "medium", "s", "m"]
    });
    let dyn_str = json!({ "$ref": "common_types.json#/$defs/DynamicString" });
    let dyn_num = json!({ "$ref": "common_types.json#/$defs/DynamicNumber" });
    let weight = json!({ "$ref": "#/$defs/Weight" });

    let mut map = Map::new();
    map.insert(
        "SwapCard".into(),
        json!({
            "type": "object",
            "properties": {
                "component": { "const": "SwapCard" },
                "from": { "type": "object" },
                "to": { "type": "object" },
                "swappable": { "type": "boolean" },
                "size": widget_size,
                "width": dyn_num,
                "weight": weight
            },
            "required": ["component", "from", "to"]
        }),
    );
    map.insert(
        "GaugeCard".into(),
        json!({
            "type": "object",
            "properties": {
                "component": { "const": "GaugeCard" },
                "title": dyn_str,
                "valueText": dyn_str,
                "unit": dyn_str,
                "subtitle": dyn_str,
                "position": dyn_num,
                "segments": { "type": "array" },
                "activeSegment": dyn_num,
                "metrics": { "type": "array" },
                "note": dyn_str,
                "size": widget_size,
                "width": dyn_num,
                "weight": weight
            },
            "required": ["component", "title", "valueText", "position", "segments", "activeSegment"]
        }),
    );
    map.insert(
        "RingCard".into(),
        json!({
            "type": "object",
            "properties": {
                "component": { "const": "RingCard" },
                "title": dyn_str,
                "badgeText": dyn_str,
                "badgeColor": dyn_str,
                "centerValue": dyn_str,
                "centerLabel": dyn_str,
                "slices": { "type": "array" },
                "total": dyn_num,
                "note": dyn_str,
                "size": widget_size,
                "width": dyn_num,
                "weight": weight
            },
            "required": ["component", "title", "centerValue", "slices"]
        }),
    );
    map.insert(
        "WaveCard".into(),
        json!({
            "type": "object",
            "properties": {
                "component": { "const": "WaveCard" },
                "title": dyn_str,
                "badgeText": dyn_str,
                "tabs": { "type": "array" },
                "valueText": dyn_str,
                "unit": dyn_str,
                "subtitle": dyn_str,
                "points": { "type": "array" },
                "color": dyn_str,
                "refLine": dyn_num,
                "highlightIndex": dyn_num,
                "metrics": { "type": "array" },
                "note": dyn_str,
                "size": widget_size,
                "width": dyn_num,
                "weight": weight
            },
            "required": ["component", "title", "valueText", "points", "color", "metrics"]
        }),
    );
    map.insert(
        "ScheduleCard".into(),
        json!({
            "type": "object",
            "properties": {
                "component": { "const": "ScheduleCard" },
                "title": dyn_str,
                "subtitle": dyn_str,
                "groups": { "type": "array" },
                "defaultIndex": dyn_num,
                "note": dyn_str,
                "size": widget_size,
                "width": dyn_num,
                "weight": weight
            },
            "required": ["component", "title", "groups"]
        }),
    );
    map.insert(
        "SpotlightCard".into(),
        json!({
            "type": "object",
            "properties": {
                "component": { "const": "SpotlightCard" },
                "title": dyn_str,
                "subtitle": dyn_str,
                "accent": dyn_str,
                "plateTop": dyn_str,
                "plateMain": dyn_str,
                "badgeText": dyn_str,
                "stats": { "type": "array" },
                "progress": { "type": "object" },
                "note": dyn_str,
                "size": widget_size,
                "width": dyn_num,
                "weight": weight
            },
            "required": ["component", "title", "accent", "plateTop", "plateMain", "stats"]
        }),
    );
    map
}
