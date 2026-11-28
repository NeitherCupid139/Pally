use crate::error::Error;
use crate::store::a2ui::{
    A2uiFrameMutation, A2uiPendingFunction, A2uiStreamRecord, A2uiSurfaceState, A2uiSurfaceWrite,
};
use crate::store::Store;
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};

use super::schema::{self, A2uiSchema};
use super::{is_allowlisted_catalog_id, A2uiProtocolError, A2uiRendererDataModel};

#[derive(Debug)]
pub struct A2uiAgentPlan {
    pub mutation: A2uiFrameMutation,
    pub surface_id: Option<String>,
    surface_write: Option<A2uiSurfaceWrite>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum A2uiRendererEventKind {
    Action {
        surface_id: String,
        name: String,
        source_component_id: String,
        user_message: Option<String>,
        context: Value,
    },
    CallAgentFunction {
        surface_id: String,
        function_call_id: String,
        function_name: String,
        catalog_id: String,
        call_function: Value,
        requires_user_activation: bool,
    },
    RendererFunctionResponse {
        function_call_id: String,
        response: Value,
    },
    Error {
        code: String,
        message: String,
        surface_id: Option<String>,
        function_call_id: Option<String>,
    },
}

pub struct A2uiProtocolSession {
    store: Store,
    session_id: String,
    schema: &'static A2uiSchema,
    surfaces: HashMap<String, A2uiSurfaceState>,
}

impl A2uiProtocolSession {
    pub fn new(store: Store, session_id: &str) -> Result<Self, A2uiProtocolError> {
        let schema = schema::get()?;
        if session_id.is_empty() {
            return Err(protocol_error("INVALID_SESSION", "A2UI sessionId 不能为空"));
        }
        let mut surfaces = HashMap::new();
        for surface in store.a2ui_surfaces(session_id).map_err(storage_error)? {
            if surface.task_id != session_id || surface.session_id != session_id {
                return Err(protocol_error(
                    "TASK_SESSION_MISMATCH",
                    "持久化 A2UI surface 的 taskId/sessionId 不一致",
                ));
            }
            surfaces.insert(surface.surface_id.clone(), surface);
        }
        Ok(Self {
            store,
            session_id: session_id.to_string(),
            schema,
            surfaces,
        })
    }

    pub fn plan_agent_envelope(
        &self,
        record: &A2uiStreamRecord,
        envelope: &Value,
    ) -> Result<A2uiAgentPlan, A2uiProtocolError> {
        self.schema.validate_agent_to_renderer(envelope)?;
        if record.task_id != self.session_id || record.session_id != record.task_id {
            return Err(protocol_error(
                "SESSION_MISMATCH",
                "A2UI message 属于其他 session",
            ));
        }
        let (kind, body) = one_payload(
            envelope,
            &[
                "createSurface",
                "updateComponents",
                "updateDataModel",
                "deleteSurface",
                "callRendererFunction",
                "agentFunctionResponse",
            ],
        )?;
        let surface_id: Option<String>;
        let mut surface_write = None;
        let mut pending_function = None;
        let mut resolve_function = None;

        match kind {
            "createSurface" => {
                let id = required_string(body, "surfaceId")?;
                if self.surfaces.contains_key(&id) {
                    return Err(protocol_error(
                        "SURFACE_ALREADY_EXISTS",
                        "createSurface 不能复用仍存在的 surfaceId",
                    ));
                }
                let catalog_id = optional_string(body, "catalogId")?.map(str::to_string);
                validate_catalog_id(catalog_id.as_deref())?;
                let components = components_map(body.get("components"))?;
                let data_model = body.get("dataModel").cloned().unwrap_or_else(|| json!({}));
                if !data_model.is_object() {
                    return Err(protocol_error(
                        "INVALID_DATA_MODEL",
                        "createSurface.dataModel 必须是对象",
                    ));
                }
                let state = A2uiSurfaceState {
                    session_id: record.session_id.clone(),
                    task_id: record.task_id.clone(),
                    bot_id: record.bot_id.clone(),
                    surface_id: id.clone(),
                    source_message_seq: record.source_message_seq,
                    stream_id: record.stream_id.clone(),
                    catalog_id,
                    send_data_model: body
                        .get("sendDataModel")
                        .and_then(Value::as_bool)
                        .unwrap_or(false),
                    components,
                    data_model,
                };
                validate_surface(&state, self.schema)?;
                surface_id = Some(id);
                surface_write = Some(A2uiSurfaceWrite::Create(state));
            }
            "updateComponents" => {
                let id = required_string(body, "surfaceId")?;
                let current = self.surfaces.get(&id).ok_or_else(|| {
                    protocol_error("UNKNOWN_SURFACE", "updateComponents 目标 surface 不存在")
                })?;
                let patches = components_map(body.get("components"))?;
                let mut updated = current.clone();
                for (component_id, patch) in patches {
                    if let Some(existing) = updated.components.get_mut(&component_id) {
                        merge_patch(existing, &patch);
                    } else {
                        updated.components.insert(component_id, patch);
                    }
                }
                validate_surface(&updated, self.schema)?;
                surface_id = Some(id);
                surface_write = Some(A2uiSurfaceWrite::Update(updated));
            }
            "updateDataModel" => {
                let id = required_string(body, "surfaceId")?;
                let current = self.surfaces.get(&id).ok_or_else(|| {
                    protocol_error("UNKNOWN_SURFACE", "updateDataModel 目标 surface 不存在")
                })?;
                let mut updated = current.clone();
                let value = body.get("value").cloned().ok_or_else(|| {
                    protocol_error("INVALID_DATA_MODEL_UPDATE", "updateDataModel 缺少 value")
                })?;
                let path = body.get("path").and_then(Value::as_str).unwrap_or("/");
                apply_data_model_update(&mut updated.data_model, path, value)?;
                validate_surface(&updated, self.schema)?;
                surface_id = Some(id);
                surface_write = Some(A2uiSurfaceWrite::Update(updated));
            }
            "deleteSurface" => {
                let id = required_string(body, "surfaceId")?;
                if !self.surfaces.contains_key(&id) {
                    return Err(protocol_error(
                        "UNKNOWN_SURFACE",
                        "deleteSurface 目标不存在",
                    ));
                }
                surface_id = Some(id.clone());
                surface_write = Some(A2uiSurfaceWrite::Delete(id));
            }
            "callRendererFunction" => {
                let id = required_string(body, "surfaceId")?;
                let surface = self.surfaces.get(&id).ok_or_else(|| {
                    protocol_error("UNKNOWN_SURFACE", "callRendererFunction surface 不存在")
                })?;
                let function_call_id = required_string(body, "functionCallId")?;
                let call_function = body.get("callFunction").ok_or_else(|| {
                    protocol_error(
                        "INVALID_FUNCTION_CALL",
                        "callRendererFunction 缺少 callFunction",
                    )
                })?;
                let (function_name, catalog_id, _requires_user_activation, allowed_callers) =
                    function_metadata(self.schema, call_function, surface)?;
                if allowed_callers != "agentOnly" && allowed_callers != "rendererOrAgent" {
                    return Err(protocol_error(
                        "CALLER_NOT_ALLOWED",
                        "Basic Catalog 不允许 agent 调用此 renderer function",
                    ));
                }
                pending_function = Some(A2uiPendingFunction {
                    function_call_id,
                    surface_id: Some(id.clone()),
                    function_name,
                    catalog_id,
                    call_json: serde_json::to_string(call_function).map_err(|_| {
                        protocol_error("INVALID_FUNCTION_CALL", "function call 无法序列化")
                    })?,
                });
                surface_id = Some(id);
            }
            "agentFunctionResponse" => {
                let response = body;
                let function_call_id = required_string(response, "functionCallId")?;
                let pending = self
                    .store
                    .a2ui_pending_function(&record.session_id, &function_call_id)
                    .map_err(storage_error)?
                    .ok_or_else(|| {
                        protocol_error(
                            "UNKNOWN_FUNCTION_CALL",
                            "agentFunctionResponse 没有匹配的 pending function call",
                        )
                    })?;
                if pending.status != "pending" {
                    return Err(protocol_error(
                        "FUNCTION_CALL_ALREADY_RESOLVED",
                        "functionCallId 已有终态响应",
                    ));
                }
                resolve_function = Some((
                    function_call_id,
                    serde_json::to_string(envelope).map_err(|_| {
                        protocol_error("INVALID_FUNCTION_RESPONSE", "function response 无法序列化")
                    })?,
                ));
                surface_id = pending.surface_id;
            }
            _ => {
                return Err(protocol_error(
                    "UNKNOWN_AGENT_MESSAGE",
                    "未支持的 A2UI agent-to-renderer 消息",
                ));
            }
        }

        let envelope_json = serde_json::to_string(envelope)
            .map_err(|_| protocol_error("INVALID_ENVELOPE", "A2UI envelope 无法序列化"))?;
        let mutation_surface = surface_write.clone();
        Ok(A2uiAgentPlan {
            mutation: A2uiFrameMutation {
                envelope_json: Some(envelope_json),
                envelope_surface_id: surface_id.clone(),
                surface: mutation_surface,
                pending_function,
                resolve_function,
                ..A2uiFrameMutation::default()
            },
            surface_id,
            surface_write,
        })
    }

    pub fn commit_agent_plan(&mut self, plan: &A2uiAgentPlan) {
        match plan.surface_write.as_ref() {
            Some(A2uiSurfaceWrite::Create(surface) | A2uiSurfaceWrite::Update(surface)) => {
                self.surfaces
                    .insert(surface.surface_id.clone(), surface.clone());
            }
            Some(A2uiSurfaceWrite::Delete(surface_id)) => {
                self.surfaces.remove(surface_id);
            }
            None => {}
        }
    }

    pub fn validate_renderer_event(
        &self,
        record: &A2uiStreamRecord,
        event: &Value,
        renderer_data_model: Option<&A2uiRendererDataModel>,
        _trusted_user_activation: bool,
    ) -> Result<A2uiRendererEventKind, A2uiProtocolError> {
        self.schema.validate_renderer_to_agent(event)?;
        if record.task_id != self.session_id
            || record.session_id != record.task_id
            || record.session_id != self.session_id
        {
            return Err(protocol_error(
                "SESSION_MISMATCH",
                "renderer event 属于其他 A2UI session",
            ));
        }
        if let Some(metadata) = renderer_data_model {
            self.validate_renderer_data_model(metadata)?;
        }
        let (kind, body) = one_payload(
            event,
            &[
                "action",
                "callAgentFunction",
                "rendererFunctionResponse",
                "error",
            ],
        )?;
        match kind {
            "action" => {
                let surface_id = required_string(body, "surfaceId")?;
                let surface = self.surfaces.get(&surface_id).ok_or_else(|| {
                    protocol_error("UNKNOWN_SURFACE", "action 指向不存在的 surface")
                })?;
                require_surface_event_owner(surface, record)?;
                require_surface_data_model(surface, renderer_data_model)?;
                let source_component_id = required_string(body, "sourceComponentId")?;
                let component = surface
                    .components
                    .get(&source_component_id)
                    .ok_or_else(|| {
                        protocol_error(
                            "UNKNOWN_COMPONENT",
                            "action sourceComponentId 不在当前 surface",
                        )
                    })?;
                let name = required_string(body, "name")?;
                validate_action_name(component, &name)?;
                Ok(A2uiRendererEventKind::Action {
                    surface_id,
                    name,
                    source_component_id,
                    user_message: body
                        .get("userMessage")
                        .and_then(Value::as_str)
                        .map(str::to_string),
                    context: body.get("context").cloned().unwrap_or_else(|| json!({})),
                })
            }
            "callAgentFunction" => {
                let surface_id = required_string(body, "surfaceId")?;
                let surface = self.surfaces.get(&surface_id).ok_or_else(|| {
                    protocol_error("UNKNOWN_SURFACE", "callAgentFunction surface 不存在")
                })?;
                require_surface_event_owner(surface, record)?;
                require_surface_data_model(surface, renderer_data_model)?;
                let function_call_id = required_string(body, "functionCallId")?;
                let call_function = body.get("callFunction").ok_or_else(|| {
                    protocol_error(
                        "INVALID_FUNCTION_CALL",
                        "callAgentFunction 缺少 callFunction",
                    )
                })?;
                let (function_name, catalog_id, requires_user_activation, allowed_callers) =
                    function_metadata(self.schema, call_function, surface)?;
                if allowed_callers != "rendererOnly" && allowed_callers != "rendererOrAgent" {
                    return Err(protocol_error(
                        "CALLER_NOT_ALLOWED",
                        "Basic Catalog 不允许 renderer 调用此 agent function",
                    ));
                }
                Ok(A2uiRendererEventKind::CallAgentFunction {
                    surface_id,
                    function_call_id,
                    function_name,
                    catalog_id,
                    call_function: call_function.clone(),
                    requires_user_activation,
                })
            }
            "rendererFunctionResponse" => {
                let response = body;
                let function_call_id = required_string(response, "functionCallId")?;
                let pending = self
                    .store
                    .a2ui_pending_function(&record.session_id, &function_call_id)
                    .map_err(storage_error)?
                    .ok_or_else(|| {
                        protocol_error(
                            "UNKNOWN_FUNCTION_CALL",
                            "rendererFunctionResponse 没有匹配的 pending call",
                        )
                    })?;
                if pending.status != "pending"
                    || pending.stream_id != record.stream_id
                    || pending.source_message_seq != record.source_message_seq
                {
                    return Err(protocol_error(
                        "FUNCTION_CALL_OWNER_MISMATCH",
                        "rendererFunctionResponse 与原始 call 的 owner 不匹配",
                    ));
                }
                let pending_surface_id = pending.surface_id.as_deref().ok_or_else(|| {
                    protocol_error(
                        "FUNCTION_CALL_OWNER_MISMATCH",
                        "renderer function call 缺少 surface owner",
                    )
                })?;
                let pending_surface = self.surfaces.get(pending_surface_id).ok_or_else(|| {
                    protocol_error(
                        "FUNCTION_CALL_OWNER_MISMATCH",
                        "renderer function surface 不存在",
                    )
                })?;
                let call_function: Value =
                    serde_json::from_str(&pending.call_json).map_err(|_| {
                        protocol_error("INVALID_FUNCTION_CALL", "pending function call is invalid")
                    })?;
                let (function_name, _, requires_activation, _) =
                    function_metadata(self.schema, &call_function, pending_surface)?;
                if requires_activation {
                    let expected = format!(
                        "Function '{function_name}' requires user activation context to execute."
                    );
                    let standard_rejection = response.get("error").is_some_and(|error| {
                        error.get("code").and_then(Value::as_str) == Some("INVALID_FUNCTION_CALL")
                            && error.get("message").and_then(Value::as_str)
                                == Some(expected.as_str())
                    });
                    if !standard_rejection {
                        return Err(protocol_error("INVALID_FUNCTION_CALL", &expected));
                    }
                }
                Ok(A2uiRendererEventKind::RendererFunctionResponse {
                    function_call_id,
                    response: response.clone(),
                })
            }
            "error" => {
                let code = required_string(body, "code")?;
                let message = required_string(body, "message")?;
                let surface_id = body
                    .get("surfaceId")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                let function_call_id = body
                    .get("functionCallId")
                    .and_then(Value::as_str)
                    .map(str::to_string);
                if let Some(id) = surface_id.as_deref() {
                    if !self.surfaces.contains_key(id) {
                        return Err(protocol_error(
                            "UNKNOWN_SURFACE",
                            "error 指向不存在的 surface",
                        ));
                    }
                }
                if let Some(call_id) = function_call_id.as_deref() {
                    let pending = self
                        .store
                        .a2ui_pending_function(&record.session_id, call_id)
                        .map_err(storage_error)?
                        .ok_or_else(|| {
                            protocol_error("UNKNOWN_FUNCTION_CALL", "error 无匹配的 function call")
                        })?;
                    if pending.status != "pending"
                        || pending.stream_id != record.stream_id
                        || pending.source_message_seq != record.source_message_seq
                    {
                        return Err(protocol_error(
                            "FUNCTION_CALL_OWNER_MISMATCH",
                            "error functionCallId 与原始 call owner 不匹配",
                        ));
                    }
                }
                Ok(A2uiRendererEventKind::Error {
                    code,
                    message,
                    surface_id,
                    function_call_id,
                })
            }
            _ => Err(protocol_error(
                "UNKNOWN_RENDERER_EVENT",
                "未支持的 A2UI renderer-to-agent event",
            )),
        }
    }

    fn validate_renderer_data_model(
        &self,
        metadata: &A2uiRendererDataModel,
    ) -> Result<(), A2uiProtocolError> {
        if metadata.version != "1.0" {
            return Err(protocol_error(
                "INVALID_RENDERER_DATA_MODEL",
                "a2uiRendererDataModel.version 必须为 1.0",
            ));
        }
        for (surface_id, model) in &metadata.surfaces {
            let surface = self.surfaces.get(surface_id).ok_or_else(|| {
                protocol_error("UNKNOWN_SURFACE", "a2uiRendererDataModel 包含未知 surface")
            })?;
            if !surface.send_data_model {
                return Err(protocol_error(
                    "DATA_MODEL_NOT_ENABLED",
                    "surface 未声明 sendDataModel: true",
                ));
            }
            if !model.is_object() {
                return Err(protocol_error(
                    "INVALID_RENDERER_DATA_MODEL",
                    "surface data model 必须是对象",
                ));
            }
        }
        Ok(())
    }
}

impl A2uiProtocolSession {
    pub fn validate_inbound_envelope(&self, envelope: &Value) -> Result<(), A2uiProtocolError> {
        self.schema.validate_renderer_to_agent(envelope)
    }
}

fn function_metadata(
    schema: &A2uiSchema,
    function_call: &Value,
    surface: &A2uiSurfaceState,
) -> Result<(String, String, bool, String), A2uiProtocolError> {
    let function_name = function_call
        .get("@call")
        .and_then(Value::as_str)
        .ok_or_else(|| protocol_error("INVALID_FUNCTION_CALL", "FunctionCall 缺少 @call"))?
        .to_string();
    let catalog_id = function_call
        .get("catalogId")
        .and_then(Value::as_str)
        .or(surface.catalog_id.as_deref())
        .ok_or_else(|| protocol_error("UNKNOWN_CATALOG", "FunctionCall 缺少 catalogId"))?
        .to_string();
    validate_catalog_id(Some(&catalog_id))?;
    let definition = schema
        .basic_function(&function_name)
        .ok_or_else(|| protocol_error("UNKNOWN_FUNCTION", "Basic Catalog 未声明此 function"))?;
    let allowed_callers = definition
        .get("allowedCallers")
        .and_then(Value::as_str)
        .unwrap_or("rendererOnly")
        .to_string();
    let requires_user_activation = definition
        .get("requiresUserActivation")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    Ok((
        function_name,
        catalog_id,
        requires_user_activation,
        allowed_callers,
    ))
}

fn validate_catalog_id(catalog_id: Option<&str>) -> Result<(), A2uiProtocolError> {
    if let Some(id) = catalog_id {
        if !is_allowlisted_catalog_id(id) {
            return Err(protocol_error(
                "UNKNOWN_CATALOG",
                "仅允许固定白名单的 A2UI Basic Catalog 或 Pally Card Catalog",
            ));
        }
    }
    Ok(())
}

fn validate_action_name(component: &Value, name: &str) -> Result<(), A2uiProtocolError> {
    if let Some(expected) = find_action_name(component) {
        if expected != name {
            return Err(protocol_error(
                "ACTION_NAME_MISMATCH",
                "action.name 与持久化 component action 不匹配",
            ));
        }
    }
    Ok(())
}

fn require_surface_event_owner(
    surface: &A2uiSurfaceState,
    record: &A2uiStreamRecord,
) -> Result<(), A2uiProtocolError> {
    if surface.session_id != record.session_id
        || surface.task_id != record.task_id
        || surface.bot_id != record.bot_id
        || surface.source_message_seq != record.source_message_seq
        || surface.stream_id != record.stream_id
    {
        return Err(protocol_error(
            "EVENT_OWNER_MISMATCH",
            "renderer event source does not own this surface",
        ));
    }
    Ok(())
}

fn find_action_name(component: &Value) -> Option<&str> {
    let action = component.get("action")?;
    action
        .get("event")
        .and_then(|event| event.get("name"))
        .and_then(Value::as_str)
        .or_else(|| action.get("name").and_then(Value::as_str))
}

fn require_surface_data_model(
    surface: &A2uiSurfaceState,
    metadata: Option<&A2uiRendererDataModel>,
) -> Result<(), A2uiProtocolError> {
    if !surface.send_data_model {
        return Ok(());
    }
    let metadata = metadata.ok_or_else(|| {
        protocol_error(
            "MISSING_RENDERER_DATA_MODEL",
            "sendDataModel surface 的 renderer event 必须携带独立 metadata",
        )
    })?;
    if !metadata.surfaces.contains_key(&surface.surface_id) {
        return Err(protocol_error(
            "MISSING_RENDERER_DATA_MODEL",
            "a2uiRendererDataModel 缺少 event 所属 surface",
        ));
    }
    Ok(())
}

fn components_map(
    components: Option<&Value>,
) -> Result<BTreeMap<String, Value>, A2uiProtocolError> {
    let Some(components) = components else {
        return Ok(BTreeMap::new());
    };
    let array = components
        .as_array()
        .ok_or_else(|| protocol_error("INVALID_COMPONENTS", "components 必须是数组"))?;
    let mut map = BTreeMap::new();
    for component in array {
        let id = component
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| protocol_error("INVALID_COMPONENTS", "component 缺少 id"))?
            .to_string();
        if map.insert(id, component.clone()).is_some() {
            return Err(protocol_error(
                "DUPLICATE_COMPONENT_ID",
                "surface 中 component id 重复",
            ));
        }
    }
    Ok(map)
}

fn validate_surface(
    surface: &A2uiSurfaceState,
    schema: &A2uiSchema,
) -> Result<(), A2uiProtocolError> {
    validate_catalog_id(surface.catalog_id.as_deref())?;
    if !surface.data_model.is_object() {
        return Err(protocol_error(
            "INVALID_DATA_MODEL",
            "A2UI data model 根必须是对象",
        ));
    }
    if surface.components.is_empty() {
        return Ok(());
    }
    let root = surface
        .components
        .get("root")
        .ok_or_else(|| protocol_error("MISSING_ROOT", "组件树必须包含 id='root'"))?;
    let _ = root;
    for component in surface.components.values() {
        let component_type = component
            .get("component")
            .and_then(Value::as_str)
            .ok_or_else(|| protocol_error("INVALID_COMPONENT", "component 缺少 component 名称"))?;
        if schema.basic_component(component_type).is_none() {
            return Err(protocol_error(
                "UNKNOWN_COMPONENT",
                "Basic Catalog 未声明此 component 类型",
            ));
        }
        let component_catalog = component
            .get("@catalogId")
            .and_then(Value::as_str)
            .or(surface.catalog_id.as_deref());
        validate_catalog_id(component_catalog)?;
        if component_catalog.is_none() {
            return Err(protocol_error(
                "UNKNOWN_CATALOG",
                "component 未提供可解析的 catalogId",
            ));
        }
    }
    validate_component_schema(surface, schema)?;
    validate_component_graph(surface, schema)
}

fn validate_component_schema(
    surface: &A2uiSurfaceState,
    schema: &A2uiSchema,
) -> Result<(), A2uiProtocolError> {
    let mut create_surface = Map::new();
    create_surface.insert(
        "surfaceId".into(),
        Value::String(surface.surface_id.clone()),
    );
    if let Some(catalog_id) = &surface.catalog_id {
        create_surface.insert("catalogId".into(), Value::String(catalog_id.clone()));
    }
    create_surface.insert(
        "components".into(),
        Value::Array(surface.components.values().cloned().collect()),
    );
    create_surface.insert("dataModel".into(), surface.data_model.clone());
    create_surface.insert("sendDataModel".into(), Value::Bool(surface.send_data_model));
    schema.validate_agent_to_renderer(&json!({"version":"1.0","createSurface":create_surface}))
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
enum PathPart {
    Key(String),
    Any,
}

fn validate_component_graph(
    surface: &A2uiSurfaceState,
    schema: &A2uiSchema,
) -> Result<(), A2uiProtocolError> {
    let mut edges: HashMap<String, Vec<String>> = HashMap::new();
    for (id, component) in &surface.components {
        let kind = component["component"].as_str().unwrap_or_default();
        let definition = schema.basic_component(kind).ok_or_else(|| {
            protocol_error("UNKNOWN_COMPONENT", "Basic Catalog 未声明此 component 类型")
        })?;
        let mut paths = Vec::new();
        collect_child_paths(definition, &mut Vec::new(), &mut paths);
        paths.sort_by(|a, b| format!("{a:?}").cmp(&format!("{b:?}")));
        paths.dedup();
        let mut refs = Vec::new();
        for path in paths {
            collect_child_refs(component, &path, &mut refs);
        }
        for child in &refs {
            if !surface.components.contains_key(child) {
                return Err(protocol_error(
                    "DANGLING_COMPONENT_REFERENCE",
                    "组件树引用了不存在的 component id",
                ));
            }
        }
        edges.insert(id.clone(), refs);
    }
    let mut visiting = HashSet::new();
    let mut visited = HashSet::new();
    visit_component("root", &edges, &mut visiting, &mut visited)?;
    if visited.len() != surface.components.len() {
        return Err(protocol_error(
            "UNREACHABLE_COMPONENT",
            "组件树包含从 root 不可达的 component",
        ));
    }
    Ok(())
}

fn collect_child_paths(schema: &Value, path: &mut Vec<PathPart>, output: &mut Vec<Vec<PathPart>>) {
    if let Some(reference) = schema.get("$ref").and_then(Value::as_str) {
        if reference.ends_with("#/$defs/Child") || reference.ends_with("#/$defs/ChildList") {
            output.push(path.clone());
            return;
        }
    }
    if let Some(properties) = schema.get("properties").and_then(Value::as_object) {
        for (key, child_schema) in properties {
            path.push(PathPart::Key(key.clone()));
            collect_child_paths(child_schema, path, output);
            path.pop();
        }
    }
    if let Some(items) = schema.get("items") {
        path.push(PathPart::Any);
        collect_child_paths(items, path, output);
        path.pop();
    }
    for key in ["oneOf", "anyOf", "allOf"] {
        if let Some(options) = schema.get(key).and_then(Value::as_array) {
            for option in options {
                collect_child_paths(option, path, output);
            }
        }
    }
}

fn collect_child_refs(instance: &Value, path: &[PathPart], output: &mut Vec<String>) {
    if path.is_empty() {
        match instance {
            Value::String(id) => output.push(id.clone()),
            Value::Array(items) => {
                for item in items {
                    collect_child_refs(item, &[], output);
                }
            }
            Value::Object(object) => {
                if let Some(id) = object.get("componentId").and_then(Value::as_str) {
                    output.push(id.to_string());
                }
            }
            _ => {}
        }
        return;
    }
    match &path[0] {
        PathPart::Key(key) => {
            if let Some(child) = instance.get(key) {
                collect_child_refs(child, &path[1..], output);
            }
        }
        PathPart::Any => {
            if let Some(items) = instance.as_array() {
                for child in items {
                    collect_child_refs(child, &path[1..], output);
                }
            }
        }
    }
}

fn visit_component(
    id: &str,
    edges: &HashMap<String, Vec<String>>,
    visiting: &mut HashSet<String>,
    visited: &mut HashSet<String>,
) -> Result<(), A2uiProtocolError> {
    if visiting.contains(id) {
        return Err(protocol_error("COMPONENT_CYCLE", "组件树包含循环引用"));
    }
    if visited.contains(id) {
        return Ok(());
    }
    visiting.insert(id.to_string());
    if let Some(children) = edges.get(id) {
        for child in children {
            visit_component(child, edges, visiting, visited)?;
        }
    }
    visiting.remove(id);
    visited.insert(id.to_string());
    Ok(())
}

fn merge_patch(target: &mut Value, patch: &Value) {
    match (target, patch) {
        (Value::Object(target), Value::Object(patch)) => {
            for (key, value) in patch {
                if value.is_null() {
                    target.remove(key);
                } else if let Some(existing) = target.get_mut(key) {
                    merge_patch(existing, value);
                } else {
                    target.insert(key.clone(), value.clone());
                }
            }
        }
        (target, patch) => *target = patch.clone(),
    }
}

fn apply_data_model_update(
    model: &mut Value,
    path: &str,
    value: Value,
) -> Result<(), A2uiProtocolError> {
    if path == "/" {
        if !value.is_object() {
            return Err(protocol_error(
                "INVALID_DATA_MODEL",
                "root dataModel 替换值必须为对象",
            ));
        }
        *model = value;
        return Ok(());
    }
    if !path.starts_with('/') {
        return Err(protocol_error(
            "INVALID_JSON_POINTER",
            "updateDataModel.path 必须是 '/' 开头的 JSON Pointer 或 '/' 根路径",
        ));
    }
    let tokens = path[1..]
        .split('/')
        .map(decode_pointer_token)
        .collect::<Result<Vec<_>, _>>()?;
    if tokens.is_empty() || tokens.iter().any(|token| token.is_empty()) {
        return Err(protocol_error(
            "INVALID_JSON_POINTER",
            "JSON Pointer path token 无效",
        ));
    }
    let (last, parents) = tokens
        .split_last()
        .ok_or_else(|| protocol_error("INVALID_JSON_POINTER", "JSON Pointer path 不能为空"))?;
    let mut parent = &mut *model;
    for token in parents {
        parent = match parent {
            Value::Object(object) => object.get_mut(token).ok_or_else(|| {
                protocol_error("DATA_MODEL_PATH_NOT_FOUND", "JSON Pointer 中间路径不存在")
            })?,
            Value::Array(array) => {
                let index = array_index(token, array.len(), false)?;
                array.get_mut(index).ok_or_else(|| {
                    protocol_error("DATA_MODEL_PATH_NOT_FOUND", "JSON Pointer 数组路径不存在")
                })?
            }
            _ => {
                return Err(protocol_error(
                    "DATA_MODEL_PATH_NOT_FOUND",
                    "JSON Pointer 中间值不是对象或数组",
                ));
            }
        };
    }
    match parent {
        Value::Object(object) => {
            if value.is_null() {
                if object.remove(last).is_none() {
                    return Err(protocol_error(
                        "DATA_MODEL_PATH_NOT_FOUND",
                        "待删除的 JSON Pointer key 不存在",
                    ));
                }
            } else {
                object.insert(last.clone(), value);
            }
        }
        Value::Array(array) => {
            let index = array_index(last, array.len(), false)?;
            if value.is_null() {
                array.remove(index);
            } else {
                array[index] = value;
            }
        }
        _ => {
            return Err(protocol_error(
                "DATA_MODEL_PATH_NOT_FOUND",
                "JSON Pointer parent 不是对象或数组",
            ));
        }
    }
    if !model.is_object() {
        return Err(protocol_error(
            "INVALID_DATA_MODEL",
            "dataModel 根必须保持为对象",
        ));
    }
    Ok(())
}

fn decode_pointer_token(token: &str) -> Result<String, A2uiProtocolError> {
    let mut output = String::with_capacity(token.len());
    let mut chars = token.chars();
    while let Some(ch) = chars.next() {
        if ch != '~' {
            output.push(ch);
            continue;
        }
        match chars.next() {
            Some('0') => output.push('~'),
            Some('1') => output.push('/'),
            _ => {
                return Err(protocol_error(
                    "INVALID_JSON_POINTER",
                    "JSON Pointer 转义无效",
                ))
            }
        }
    }
    Ok(output)
}

fn array_index(token: &str, len: usize, allow_end: bool) -> Result<usize, A2uiProtocolError> {
    let index = token
        .parse::<usize>()
        .map_err(|_| protocol_error("INVALID_JSON_POINTER", "JSON Pointer 数组索引无效"))?;
    if index > len || (!allow_end && index == len) {
        return Err(protocol_error(
            "DATA_MODEL_PATH_NOT_FOUND",
            "JSON Pointer 数组索引越界",
        ));
    }
    Ok(index)
}

fn one_payload<'a>(
    envelope: &'a Value,
    allowed: &[&'a str],
) -> Result<(&'a str, &'a Value), A2uiProtocolError> {
    let object = envelope
        .as_object()
        .ok_or_else(|| protocol_error("INVALID_ENVELOPE", "A2UI envelope 必须是 JSON object"))?;
    let mut found = allowed
        .iter()
        .filter_map(|key| object.get(*key).map(|value| (*key, value)));
    let (kind, value) = found
        .next()
        .ok_or_else(|| protocol_error("INVALID_ENVELOPE", "A2UI envelope 缺少消息字段"))?;
    if found.next().is_some() {
        return Err(protocol_error(
            "INVALID_ENVELOPE",
            "A2UI envelope 不能包含多个消息字段",
        ));
    }
    Ok((kind, value))
}

fn required_string(value: &Value, key: &str) -> Result<String, A2uiProtocolError> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .ok_or_else(|| {
            protocol_error(
                "INVALID_PROTOCOL_FIELD",
                &format!("A2UI 字段 {key} 必须是非空字符串"),
            )
        })
}

fn optional_string<'a>(value: &'a Value, key: &str) -> Result<Option<&'a str>, A2uiProtocolError> {
    match value.get(key) {
        None => Ok(None),
        Some(Value::String(value)) => Ok(Some(value)),
        _ => Err(protocol_error(
            "INVALID_PROTOCOL_FIELD",
            &format!("A2UI 字段 {key} 必须是字符串"),
        )),
    }
}

fn protocol_error(code: &str, message: &str) -> A2uiProtocolError {
    A2uiProtocolError::new(code, message)
}

fn storage_error(_error: Error) -> A2uiProtocolError {
    A2uiProtocolError::retryable(
        "A2UI_STORAGE_ERROR",
        "A2UI session state could not be read or committed",
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn update_data_model_root_patch_and_null_delete() {
        let mut model = json!({"user":{"name":"Ada","age":36},"items":["a","b"]});
        apply_data_model_update(&mut model, "/user/name", json!("Grace")).unwrap();
        apply_data_model_update(&mut model, "/user/age", Value::Null).unwrap();
        apply_data_model_update(&mut model, "/items/0", Value::Null).unwrap();
        assert_eq!(model, json!({"user":{"name":"Grace"},"items":["b"]}));
        apply_data_model_update(&mut model, "/", json!({"replacement":true})).unwrap();
        assert_eq!(model, json!({"replacement":true}));
    }

    #[test]
    fn data_model_rejects_malformed_pointer_and_missing_path() {
        let mut model = json!({"a":1});
        assert!(apply_data_model_update(&mut model, "/bad~2token", json!(1)).is_err());
        assert!(apply_data_model_update(&mut model, "/missing/value", json!(1)).is_err());
        assert_eq!(model, json!({"a":1}));
    }

    #[test]
    fn merge_patch_null_deletes_nested_fields() {
        let mut target = json!({"component":"Card","style":{"color":"red","size":2}});
        merge_patch(&mut target, &json!({"style":{"color":null}}));
        assert_eq!(target, json!({"component":"Card","style":{"size":2}}));
    }

    #[test]
    fn pally_card_catalog_schema_accepts_six_archetypes_and_rejects_untrusted() {
        let schema = schema::get().expect("A2UI schema should initialize");
        let pally_id = super::super::PALLY_CARD_CATALOG_ID;
        assert!(validate_catalog_id(Some(pally_id)).is_ok());
        assert!(validate_catalog_id(Some("https://untrusted.example/catalog.json")).is_err());

        let envelopes = [
            json!({"version":"1.0","createSurface":{"surfaceId":"s-swap","catalogId":pally_id,"components":[{"id":"root","component":"SwapCard","size":"medium","from":{"label":"A","value":"1","badge":{"code":"A","symbol":"A","bg":"#000"}},"to":{"label":"B","value":"2","badge":{"code":"B","symbol":"B","bg":"#111"}}}]}}),
            json!({"version":"1.0","createSurface":{"surfaceId":"s-gauge","catalogId":pally_id,"components":[{"id":"root","component":"GaugeCard","title":"评分","valueText":{"@path":"/score"},"position":0.9,"activeSegment":1,"segments":[{"weight":50,"color":"#f00","label":"低"},{"weight":50,"color":"#0f0","label":"高"}]}],"dataModel":{"score":"92"}}}),
            json!({"version":"1.0","createSurface":{"surfaceId":"s-ring","catalogId":pally_id,"components":[{"id":"root","component":"RingCard","title":"开支","centerValue":"¥9,210","slices":[{"label":"居住","value":4800,"color":"#3b82f6","display":"¥4,800"}]}]}}),
            json!({"version":"1.0","createSurface":{"surfaceId":"s-wave","catalogId":pally_id,"components":[{"id":"root","component":"WaveCard","title":"QPS","valueText":"3,180","points":[0.2,0.8,0.5],"color":"#0ea5e9","metrics":[{"label":"均值","value":"1,420"}]}]}}),
            json!({"version":"1.0","createSurface":{"surfaceId":"s-sched","catalogId":pally_id,"components":[{"id":"root","component":"ScheduleCard","title":"排期","groups":[{"tab":"灰度","items":[{"title":"步骤 1","color":"#10b981"}]}]}]}}),
            json!({"version":"1.0","createSurface":{"surfaceId":"s-spot","catalogId":pally_id,"components":[{"id":"root","component":"SpotlightCard","title":"上线","accent":"#6366f1","plateTop":"DEC","plateMain":"15","stats":[{"label":"剩余","value":"2 项"}]}]}}),
        ];
        for env in &envelopes {
            schema
                .validate_agent_to_renderer(env)
                .expect("Pally Card Catalog envelope should validate");
        }
        assert!(schema
            .validate_agent_to_renderer(&json!({"version":"1.0","createSurface":{"surfaceId":"s-bad","catalogId":pally_id,"components":[{"id":"root","component":"ArbitraryHTML"}]}}))
            .is_err());
    }
}
