//! Collaboration domain service shared by local REST handlers and native-host adapters.
//! The owner principal is installation-local and is never accepted from request JSON.

use std::collections::HashSet;

use rusqlite::{params, OptionalExtension};
use serde_json::{json, Value};

use crate::error::{Error, Result};
use crate::store::Store;

pub const LOCAL_OWNER_ID: &str = "local-owner";
const CONTEXT_TTL_MS: i64 = 24 * 60 * 60 * 1000;
const PREVIEW_TTL_MS: i64 = 5 * 60 * 1000;
const MAX_GROUP_MEMBERS: usize = 20;
const MAX_MESSAGES: usize = 200;
const MAX_CONTEXT_ITEMS: usize = 100;
const ALLOWED_ACTIONS: &[&str] = &["read_context", "summarize", "draft"];

#[derive(Clone)]
pub struct CollaborationService {
    store: Store,
}

impl CollaborationService {
    pub fn new(store: Store) -> Self {
        Self { store }
    }

    pub fn assistants(&self) -> Result<Vec<Value>> {
        self.store.with(|conn| {
            let mut q = conn.prepare(
                "SELECT agent_id,name FROM agents ORDER BY name COLLATE NOCASE,agent_id",
            )?;
            let rows = q.query_map([], |r| {
                Ok(json!({"id":r.get::<_,String>(0)?,"name":r.get::<_,String>(1)?}))
            })?;
            Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
        })
    }

    pub fn list_groups(&self, owner: &str) -> Result<Vec<Value>> {
        let ids = self.store.with(|conn| {
            let mut q = conn.prepare("SELECT id FROM collab_groups WHERE owner_user_id=?1 ORDER BY updated_at DESC LIMIT 100")?;
            let rows = q.query_map([owner], |r| r.get::<_,String>(0))?;
            Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
        })?;
        ids.iter().map(|id| self.get_group(owner, id)).collect()
    }

    pub fn get_group(&self, owner: &str, group_id: &str) -> Result<Value> {
        let basic = self.store.with(|conn| Ok(conn.query_row(
            "SELECT id,title,owner_user_id,revision FROM collab_groups WHERE id=?1 AND owner_user_id=?2",
            params![group_id,owner], |r| Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,i64>(3)?)),
        ).optional()?))?;
        let Some((id, title, owner_id, revision)) = basic else {
            return Ok(Value::Null);
        };
        let members = self.store.with(|conn| {
            let mut q=conn.prepare("SELECT m.actor_id,m.actor_type,m.role,m.status,COALESCE(a.name,CASE WHEN m.actor_type='user' THEN '你' ELSE m.actor_id END) FROM collab_group_members m LEFT JOIN agents a ON m.actor_type='assistant' AND a.agent_id=m.actor_id WHERE m.group_id=?1 AND m.status='active' ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'coordinator' THEN 1 ELSE 2 END,m.actor_id")?;
            let rows=q.query_map([group_id],|r|Ok(json!({"id":r.get::<_,String>(0)?,"actorType":r.get::<_,String>(1)?,"role":r.get::<_,String>(2)?,"status":r.get::<_,String>(3)?,"name":r.get::<_,String>(4)?})))?;
            Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
        })?;
        let messages = self.store.with(|conn| {
            let mut q=conn.prepare("SELECT m.id,m.sender_id,m.sender_type,m.body,m.created_at,m.attachment_ids_json,COALESCE(a.name,CASE WHEN m.sender_type='user' THEN '你' ELSE m.sender_id END) FROM collab_messages m LEFT JOIN agents a ON m.sender_type='assistant' AND a.agent_id=m.sender_id WHERE m.group_id=?1 ORDER BY m.sequence DESC LIMIT ?2")?;
            let rows=q.query_map(params![group_id,MAX_MESSAGES as i64],|r| {
                let ids_raw:String=r.get(5)?; let ids:Vec<String>=serde_json::from_str(&ids_raw).unwrap_or_default();
                Ok((json!({"id":r.get::<_,String>(0)?,"senderId":r.get::<_,String>(1)?,"senderType":r.get::<_,String>(2)?,"body":r.get::<_,String>(3)?,"createdAt":r.get::<_,i64>(4)?,"senderName":r.get::<_,String>(6)?}),ids))
            })?;
            let mut out=Vec::new();
            for row in rows {
                let (mut item,ids)=row?; let mut attachments=Vec::new();
                for aid in ids { if let Some((name,))=conn.query_row("SELECT name FROM collab_attachments WHERE id=?1 AND group_id=?2",params![aid,group_id],|r|Ok((r.get::<_,String>(0)?,))).optional()? { attachments.push(json!({"id":aid,"name":name})); } }
                item["attachments"]=json!(attachments); out.push(item);
            }
        out.reverse(); Ok(out)
        })?;
        let task_rows = self.store.with(|conn| {
            let mut q = conn.prepare(
                "SELECT a.id,
                        COALESCE(a.run_id,source_run.run_id,(SELECT r2.id FROM runs r2 WHERE r2.task_id=a.task_id ORDER BY r2.created_at DESC LIMIT 1),''),
                        COALESCE(linked_run.status,''),a.title,a.created_by_user_id,a.assignee_agent_id,
                        CASE WHEN a.status='cancel_requested' THEN 'cancel_requested' ELSE COALESCE(t.state,a.status) END,
                        a.task_id,a.context_bundle_id,b.status,b.expires_at,COALESCE(ag.name,a.assignee_agent_id)
                 FROM collab_assignments a
                 LEFT JOIN tasks t ON t.id=a.task_id
                 LEFT JOIN collab_assignment_runs source_run ON source_run.assignment_id=a.id
                 LEFT JOIN runs linked_run ON linked_run.id=COALESCE(a.run_id,source_run.run_id,(SELECT r2.id FROM runs r2 WHERE r2.task_id=a.task_id ORDER BY r2.created_at DESC LIMIT 1))
                 LEFT JOIN collab_context_bundles b ON b.id=a.context_bundle_id
                 LEFT JOIN agents ag ON ag.agent_id=a.assignee_agent_id
                 WHERE a.group_id=?1 ORDER BY a.created_at DESC LIMIT 100",
            )?;
            let rows = q.query_map([group_id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, Option<String>>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, Option<String>>(9)?,
                    r.get::<_, Option<i64>>(10)?,
                    r.get::<_, String>(11)?,
                ))
            })?;
            Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
        })?;
        let mut tasks = Vec::new();
        let now = crate::util::now_ms();
        for (
            aid,
            run_id,
            run_status,
            task_title,
            created_by,
            assignee,
            status,
            task_id,
            bundle_id,
            bundle_status,
            expires_at,
            assignee_name,
        ) in task_rows
        {
            let completed = matches!(status.as_str(), "succeeded" | "completed" | "cancelled");
            let access = if completed
                || bundle_status.as_deref() != Some("active")
                || expires_at.unwrap_or(0) <= now
            {
                "revoked"
            } else {
                "limited"
            };
            let can_cancel = matches!(
                status.as_str(),
                "pending"
                    | "accepted"
                    | "queued"
                    | "running"
                    | "waiting_approval"
                    | "interrupted"
                    | "waiting_user"
            );
            let can_resume = if !run_id.is_empty() && status == "interrupted" {
                self.store.can_resume_run(&run_id).unwrap_or(false)
            } else {
                false
            };
            tasks.push(json!({"id":aid,"runId":run_id,"runStatus":run_status,"title":task_title,"createdBy":created_by,"assignedTo":assignee_name,"assignedToId":assignee,"status":status,"canCancel":can_cancel,"canResume":can_resume,"contextAccess":access,"contextExpiresAt":expires_at,"contextBundleId":bundle_id,"taskId":task_id}));
        }
        Ok(
            json!({"id":id,"title":title,"ownerUserId":owner_id,"revision":revision,"members":members,"messages":messages,"tasks":tasks}),
        )
    }

    pub fn create_group(
        &self,
        owner: &str,
        title: &str,
        members: &[String],
        key: &str,
    ) -> Result<Value> {
        let title = title.trim();
        if title.is_empty()
            || title.chars().count() > 100
            || key.trim().is_empty()
            || key.len() > 200
            || members.len() > MAX_GROUP_MEMBERS
        {
            return Err(Error::store("群组字段不合法"));
        }
        let unique: HashSet<&str> = members.iter().map(String::as_str).collect();
        if unique.len() != members.len() {
            return Err(Error::store("成员 ID 重复"));
        }
        let now = crate::util::now_ms();
        let group_id = uuid::Uuid::new_v4().to_string();
        let out=self.store.with_mut(|conn| {
            let tx=conn.transaction()?;
            if let Some((saved,))=tx.query_row("SELECT response_json FROM collab_idempotency WHERE idempotency_key=?1 AND owner_user_id=?2 AND method='groups.create'",params![key,owner],|r|Ok((r.get::<_,String>(0)?,))).optional()? { return Ok(serde_json::from_str::<Value>(&saved).unwrap_or(Value::Null)); }
            for agent in members { let exists:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM agents WHERE agent_id=?1)",[agent],|r|r.get(0))?; if exists==0{return Err(Error::store("群组成员助理不存在"));} }
            tx.execute("INSERT INTO collab_groups(id,owner_user_id,title,revision,idempotency_key,created_at,updated_at) VALUES(?1,?2,?3,1,?4,?5,?5)",params![group_id,owner,title,key,now])?;
            tx.execute("INSERT INTO collab_group_members(group_id,actor_type,actor_id,role,status,created_at) VALUES(?1,'user',?2,'owner','active',?3)",params![group_id,owner,now])?;
            for agent in members { tx.execute("INSERT INTO collab_group_members(group_id,actor_type,actor_id,role,status,created_at) VALUES(?1,'assistant',?2,'member','active',?3)",params![group_id,agent,now])?; }
            let response=json!({"groupId":group_id});
            tx.execute("INSERT INTO collab_idempotency(idempotency_key,owner_user_id,method,response_json,created_at) VALUES(?1,?2,'groups.create',?3,?4)",params![key,owner,response.to_string(),now])?;
            emit(&tx,&group_id,"group.created",json!({"group_id":group_id,"revision":1}),now)?; tx.commit()?; Ok(response)
        })?;
        if out["groupId"].is_string() {
            self.get_group(owner, out["groupId"].as_str().unwrap_or(""))
        } else {
            Ok(out)
        }
    }

    pub fn send_message(
        &self,
        owner: &str,
        group_id: &str,
        body: &str,
        attachments: &[String],
        key: &str,
    ) -> Result<Value> {
        let body = body.trim();
        if body.is_empty() || body.len() > 16_384 || key.trim().is_empty() || attachments.len() > 20
        {
            return Err(Error::store("消息字段不合法"));
        }
        let now = crate::util::now_ms();
        let msg_id = uuid::Uuid::new_v4().to_string();
        let out=self.store.with_mut(|conn| {
            let tx=conn.transaction()?;
            let member:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM collab_groups WHERE id=?1 AND owner_user_id=?2)",params![group_id,owner],|r|r.get(0))?; if member==0{return Err(Error::store("群组不存在或无权访问"));}
            if let Some((saved,))=tx.query_row("SELECT response_json FROM collab_idempotency WHERE idempotency_key=?1 AND owner_user_id=?2 AND method='messages.send'",params![key,owner],|r|Ok((r.get::<_,String>(0)?,))).optional()? { return Ok(serde_json::from_str::<Value>(&saved).unwrap_or(Value::Null)); }
            let mut uniq=HashSet::new(); for a in attachments { if !uniq.insert(a) {return Err(Error::store("附件 ID 重复"));} let exists:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM collab_attachments WHERE id=?1 AND group_id=?2)",params![a,group_id],|r|r.get(0))?; if exists==0{return Err(Error::store("附件不存在或不属于该群组"));} }
            let seq:i64=tx.query_row("SELECT COALESCE(MAX(sequence),0)+1 FROM collab_messages WHERE group_id=?1",[group_id],|r|r.get(0))?;
            tx.execute("INSERT INTO collab_messages(id,group_id,sequence,sender_type,sender_id,body,attachment_ids_json,idempotency_key,created_at) VALUES(?1,?2,?3,'user',?4,?5,?6,?7,?8)",params![msg_id,group_id,seq,owner,body,serde_json::to_string(attachments).unwrap_or_else(|_|"[]".into()),key,now])?;
            tx.execute("UPDATE collab_groups SET revision=revision+1,updated_at=?2 WHERE id=?1",params![group_id,now])?;
            let response=json!({"messageId":msg_id,"sequence":seq});
            tx.execute("INSERT INTO collab_idempotency(idempotency_key,owner_user_id,method,response_json,created_at) VALUES(?1,?2,'messages.send',?3,?4)",params![key,owner,response.to_string(),now])?;
            emit(&tx,group_id,"message.created",json!({"group_id":group_id,"message_id":msg_id,"sequence":seq}),now)?; tx.commit()?; Ok(response)
        })?;
        Ok(out)
    }

    pub fn preview_context(
        &self,
        owner: &str,
        group_id: &str,
        recipient: &str,
        message_ids: &[String],
        attachment_ids: &[String],
        requested_actions: &[String],
    ) -> Result<Value> {
        if message_ids.is_empty()
            || message_ids.len() > MAX_CONTEXT_ITEMS
            || attachment_ids.len() > MAX_CONTEXT_ITEMS
        {
            return Err(Error::store("上下文范围为空或超限"));
        }
        if requested_actions.len() > 32 {
            return Err(Error::store("requestedActions 超限"));
        }
        let mut seen = HashSet::new();
        if message_ids.iter().any(|x| !seen.insert(x)) {
            return Err(Error::store("消息 ID 重复"));
        }
        let mut seen_attachments = HashSet::new();
        if attachment_ids.iter().any(|x| !seen_attachments.insert(x)) {
            return Err(Error::store("附件 ID 重复"));
        }
        let mut requested = Vec::new();
        for action in requested_actions {
            if !requested.contains(action) {
                requested.push(action.clone());
            }
        }
        if requested.is_empty() {
            requested.push("read_context".to_string());
        }
        let effective: Vec<String> = requested
            .iter()
            .filter(|a| ALLOWED_ACTIONS.contains(&a.as_str()))
            .cloned()
            .collect();
        let denied: Vec<String> = requested
            .iter()
            .filter(|a| !ALLOWED_ACTIONS.contains(&a.as_str()))
            .cloned()
            .collect();
        let mode = if effective.iter().any(|a| a != "read_context") {
            "scoped"
        } else {
            "read_only"
        };
        let preview_id = uuid::Uuid::new_v4().to_string();
        let now = crate::util::now_ms();
        let expires = now + PREVIEW_TTL_MS;
        self.store.with_mut(|conn|{let tx=conn.transaction()?;
            let owner_ok:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM collab_groups WHERE id=?1 AND owner_user_id=?2)",params![group_id,owner],|r|r.get(0))?; if owner_ok==0{return Err(Error::store("群组不存在或无权预览"));}
            let recipient_ok:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM collab_group_members WHERE group_id=?1 AND actor_type='assistant' AND actor_id=?2 AND status='active')",params![group_id,recipient],|r|r.get(0))?; if recipient_ok==0{return Err(Error::store("recipientAgentId 不是有效群组成员"));}
            let mut associated=HashSet::new(); let mut items=Vec::new();
            for (ordinal,id) in message_ids.iter().enumerate(){
                let row=tx.query_row("SELECT m.sender_id,m.sender_type,m.body,COALESCE(a.name,CASE WHEN m.sender_type='user' THEN '你' ELSE m.sender_id END),m.attachment_ids_json FROM collab_messages m LEFT JOIN agents a ON m.sender_type='assistant' AND a.agent_id=m.sender_id WHERE m.id=?1 AND m.group_id=?2",params![id,group_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,String>(3)?,r.get::<_,String>(4)?))).optional()?;
                let Some((_sender,kind,body,sender_name,raw_attachments))=row else{return Err(Error::store("选择的消息不属于该群组"));};
                associated.extend(serde_json::from_str::<Vec<String>>(&raw_attachments).unwrap_or_default());
                let excerpt:String=body.chars().filter(|c|!c.is_control()||*c=='\n').take(240).collect();
                let label=format!("{} · {}",sender_name,if kind=="user"{"用户消息"}else{"助理消息"}); let hash=content_hash(body.as_bytes());
                tx.execute("INSERT INTO collab_preview_items(preview_id,kind,item_id,label,safe_excerpt,mime_type,source_hash,access,ordinal) VALUES(?1,'message',?2,?3,?4,NULL,?5,'read_only',?6)",params![preview_id,id,label,excerpt,hash,ordinal as i64])?;
                items.push(json!({"kind":"message","id":id,"label":label,"safeExcerpt":excerpt,"access":"read_only"}));
            }
            for (index,id) in attachment_ids.iter().enumerate(){
                if !associated.contains(id){return Err(Error::store("所选附件未包含在选定消息中"));}
                let row=tx.query_row("SELECT name,media_type,content FROM collab_attachments WHERE id=?1 AND group_id=?2",params![id,group_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,Vec<u8>>(2)?))).optional()?;
                let Some((name,mime,bytes))=row else{return Err(Error::store("选择的附件不属于该群组"));}; let hash=content_hash(&bytes);
                tx.execute("INSERT INTO collab_preview_items(preview_id,kind,item_id,label,safe_excerpt,mime_type,source_hash,access,ordinal) VALUES(?1,'attachment',?2,?3,NULL,?4,?5,'read_only',?6)",params![preview_id,id,name,mime,hash,(message_ids.len()+index) as i64])?;
                items.push(json!({"kind":"attachment","id":id,"label":name,"mimeType":mime,"access":"read_only"}));
            }
            tx.execute("INSERT INTO collab_previews(id,group_id,owner_user_id,recipient_agent_id,requested_actions_json,effective_actions_json,denied_actions_json,access_mode,state,expires_at,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,'preview_only',?9,?10)",params![preview_id,group_id,owner,recipient,serde_json::to_string(&requested).unwrap_or_else(|_|"[]".into()),serde_json::to_string(&effective).unwrap_or_else(|_|"[]".into()),serde_json::to_string(&denied).unwrap_or_else(|_|"[]".into()),mode,expires,now])?;
            tx.commit()?; Ok(json!({"previewId":preview_id,"recipientAgentId":recipient,"items":items,"requestedActions":requested,"effectiveActions":effective,"deniedActions":denied,"accessMode":mode,"previewExpiresAt":expires,"accessTtlMaxSeconds":CONTEXT_TTL_MS/1000,"state":"preview_only"}))
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn create_assignment(
        &self,
        owner: &str,
        group_id: &str,
        title: &str,
        recipient: &str,
        preview_id: &str,
        key: &str,
        parent: Option<&str>,
    ) -> Result<Value> {
        let title = title.trim();
        if title.is_empty()
            || title.len() > 200
            || key.trim().is_empty()
            || preview_id.trim().is_empty()
        {
            return Err(Error::store("assignment 字段不合法"));
        }
        let aid = uuid::Uuid::new_v4().to_string();
        let bid = uuid::Uuid::new_v4().to_string();
        let now = crate::util::now_ms();
        let request = json!({"groupId":group_id,"title":title,"recipientAgentId":recipient,"previewId":preview_id,"parentAssignmentId":parent});
        let request_hash = content_hash(request.to_string().as_bytes());
        self.store.with_mut(|conn|{let tx=conn.transaction()?;
            if let Some((saved,hash))=tx.query_row("SELECT response_json,request_hash FROM collab_idempotency WHERE idempotency_key=?1 AND owner_user_id=?2 AND method='assignments.create'",params![key,owner],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).optional()? {
                if hash!=request_hash{return Err(Error::store("同一 Idempotency-Key 不可用于不同 assignment scope"));}
                return Ok(serde_json::from_str::<Value>(&saved).unwrap_or(Value::Null));
            }
            let owner_ok:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM collab_groups WHERE id=?1 AND owner_user_id=?2)",params![group_id,owner],|r|r.get(0))?; if owner_ok==0{return Err(Error::store("群组不存在或无权分派"));}
            let recipient_ok:i64=tx.query_row("SELECT EXISTS(SELECT 1 FROM collab_group_members WHERE group_id=?1 AND actor_type='assistant' AND actor_id=?2 AND status='active')",params![group_id,recipient],|r|r.get(0))?; if recipient_ok==0{return Err(stale_preview("接收助理的群组访问范围已收窄，请重新预览"));}
            let row=tx.query_row("SELECT recipient_agent_id,requested_actions_json,effective_actions_json,denied_actions_json,state,expires_at FROM collab_previews WHERE id=?1 AND group_id=?2 AND owner_user_id=?3",params![preview_id,group_id,owner],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,String>(3)?,r.get::<_,String>(4)?,r.get::<_,i64>(5)?))).optional()?;
            let Some((preview_recipient,requested_raw,effective_raw,denied_raw,preview_state,preview_expiry))=row else{return Err(stale_preview("预览不存在或范围不匹配，请重新预览"));};
            if preview_recipient!=recipient{return Err(stale_preview("预览接收助理已变化，请重新预览"));}
            if preview_state!="preview_only"||preview_expiry<=now{return Err(stale_preview("预览已消费、撤销或过期，请重新预览"));}
            let effective:Vec<String>=serde_json::from_str(&effective_raw).unwrap_or_default(); let requested:Vec<String>=serde_json::from_str(&requested_raw).unwrap_or_default(); let denied:Vec<String>=serde_json::from_str(&denied_raw).unwrap_or_default();
            let current_effective:Vec<String>=requested.iter().filter(|a|ALLOWED_ACTIONS.contains(&a.as_str())).cloned().collect(); let current_denied:Vec<String>=requested.iter().filter(|a|!ALLOWED_ACTIONS.contains(&a.as_str())).cloned().collect();
            if effective!=current_effective||denied!=current_denied{return Err(stale_preview("预览授权范围已收窄或变化，请重新预览"));}
            let mut q=tx.prepare("SELECT kind,item_id,source_hash FROM collab_preview_items WHERE preview_id=?1 ORDER BY ordinal")?;
            let rows=q.query_map([preview_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?)))?;
            let preview_items=rows.collect::<rusqlite::Result<Vec<_>>>()?; drop(q);
            if preview_items.is_empty(){return Err(stale_preview("预览上下文已失效，请重新预览"));}
            let message_ids:Vec<String>=preview_items.iter().filter(|(kind,_,_)|kind=="message").map(|(_,id,_)|id.clone()).collect();
            let attachment_ids:Vec<String>=preview_items.iter().filter(|(kind,_,_)|kind=="attachment").map(|(_,id,_)|id.clone()).collect();
            if message_ids.is_empty(){return Err(stale_preview("预览上下文已失效，请重新预览"));}
            let mut associated=HashSet::new();
            for (kind,id,expected_hash) in &preview_items {
                if kind=="message" {let raw:Option<String>=tx.query_row("SELECT body FROM collab_messages WHERE id=?1 AND group_id=?2",params![id,group_id],|r|r.get::<_,String>(0)).optional()?; let Some(body)=raw else{return Err(stale_preview("预览消息已变化，请重新预览"));}; if content_hash(body.as_bytes())!=*expected_hash{return Err(stale_preview("预览消息内容已变化，请重新预览"));} let raw_att:String=tx.query_row("SELECT attachment_ids_json FROM collab_messages WHERE id=?1",[id],|r|r.get(0))?; associated.extend(serde_json::from_str::<Vec<String>>(&raw_att).unwrap_or_default()); }
                else if kind=="attachment" {let current:Option<Vec<u8>>=tx.query_row("SELECT content FROM collab_attachments WHERE id=?1 AND group_id=?2",params![id,group_id],|r|r.get(0)).optional()?; if current.as_deref().map(content_hash).as_deref()!=Some(expected_hash.as_str()){return Err(stale_preview("预览附件已变化，请重新预览"));}}
                else{return Err(Error::store("未知 preview item kind"));}
            }
            if attachment_ids.iter().any(|id|!associated.contains(id)){return Err(stale_preview("预览附件与所选消息的关联已变化，请重新预览"));}
            let mut chain=Vec::<String>::new(); let mut parent_id=None;
            if let Some(parent_raw)=parent {let row=tx.query_row("SELECT id,group_id,assignee_agent_id,status,delegation_chain_json FROM collab_assignments WHERE id=?1",[parent_raw],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,String>(3)?,r.get::<_,String>(4)?))).optional()?; let Some((pid,pg,pa,ps,raw))=row else{return Err(Error::store("上游 assignment 不存在"));}; if pg!=group_id||!matches!(ps.as_str(),"accepted"|"running"|"waiting_user"){return Err(Error::store("上游 assignment 当前不可委派"));} chain=serde_json::from_str(&raw).unwrap_or_default(); if !chain.contains(&pa){chain.push(pa);}
                if chain.len()>=8||chain.contains(&recipient.to_string()){return Err(Error::store("委派链超限或检测到循环委派"));} parent_id=Some(pid);}
            let bundle_expiry=now+CONTEXT_TTL_MS;
            tx.execute("INSERT INTO collab_context_bundles(id,group_id,assignment_id,owner_user_id,allowed_actions_json,status,expires_at,created_at) VALUES(?1,?2,?3,?4,?5,'active',?6,?7)",params![bid,group_id,aid,owner,serde_json::to_string(&effective).unwrap_or_else(|_|"[]".into()),bundle_expiry,now])?;
            for (i,id) in message_ids.iter().enumerate(){tx.execute("INSERT INTO collab_context_items(bundle_id,item_type,item_id,ordinal) VALUES(?1,'message',?2,?3)",params![bid,id,i as i64])?;}
            for (i,id) in attachment_ids.iter().enumerate(){tx.execute("INSERT INTO collab_context_items(bundle_id,item_type,item_id,ordinal) VALUES(?1,'attachment',?2,?3)",params![bid,id,(message_ids.len()+i) as i64])?;}
            tx.execute("INSERT INTO collab_assignments(id,group_id,parent_assignment_id,created_by_user_id,assignee_agent_id,title,status,preview_id,context_bundle_id,delegation_chain_json,idempotency_key,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,'pending',?7,?8,?9,?10,?11,?11)",params![aid,group_id,parent_id,owner,recipient,title,preview_id,bid,serde_json::to_string(&chain).unwrap_or_else(|_|"[]".into()),key,now])?;
            tx.execute("UPDATE collab_previews SET state='consumed',consumed_at=?2 WHERE id=?1 AND state='preview_only'",params![preview_id,now])?;
            let response=json!({"assignmentId":aid,"contextBundleId":bid,"status":"pending","bundleExpiresAt":bundle_expiry,"runId":Value::Null});
            tx.execute("INSERT INTO collab_idempotency(idempotency_key,owner_user_id,method,request_hash,response_json,created_at) VALUES(?1,?2,'assignments.create',?3,?4,?5)",params![key,owner,request_hash,response.to_string(),now])?;
            emit(&tx,group_id,"assignment.created",json!({"group_id":group_id,"assignment_id":aid,"status":"pending"}),now)?; tx.commit()?; Ok(response)
        })
    }

    pub fn accept_assignment(&self, owner: &str, assignment_id: &str, key: &str) -> Result<Value> {
        if key.trim().is_empty() {
            return Err(Error::store("accept 缺少幂等键"));
        }
        let now = crate::util::now_ms();
        let proposed_task_id = uuid::Uuid::new_v4().to_string();
        let mut base = self.store.with_mut(|conn| {
            let tx = conn.transaction()?;
            let row = tx
                .query_row(
                    "SELECT group_id,assignee_agent_id,title,status,task_id,run_id,context_bundle_id
                     FROM collab_assignments WHERE id=?1 AND created_by_user_id=?2",
                    params![assignment_id, owner],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                            r.get::<_, Option<String>>(4)?,
                            r.get::<_, Option<String>>(5)?,
                            r.get::<_, String>(6)?,
                        ))
                    },
                )
                .optional()?;
            let Some((gid, agent, title, status, task_id, run_id, bundle)) = row else {
                return Ok(Value::Null);
            };
            if let Some((raw,)) = tx
                .query_row(
                    "SELECT response_json FROM collab_idempotency
                     WHERE idempotency_key=?1 AND owner_user_id=?2 AND method='assignments.accept'",
                    params![key, owner],
                    |r| Ok((r.get::<_, String>(0)?,)),
                )
                .optional()?
            {
                let saved = serde_json::from_str::<Value>(&raw).unwrap_or(Value::Null);
                if saved["assignmentId"].as_str() != Some(assignment_id) {
                    return Err(Error::store(
                        "accept Idempotency-Key 已用于其他 assignment",
                    ));
                }
            }
            let had_task_id = task_id.is_some();
            let task_id = task_id.unwrap_or(proposed_task_id.clone());
            if !had_task_id && status != "pending" && status != "accepted" {
                return Err(Error::store("assignment 不可接受"));
            }
            // 已持久关联的 Run 可幂等读取，即使任务完成后上下文 bundle 已撤销。
            if run_id.is_none() {
                let valid: i64 = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM collab_context_bundles
                     WHERE id=?1 AND status='active' AND expires_at>?2)",
                    params![bundle, now],
                    |r| r.get(0),
                )?;
                if valid == 0 {
                    return Err(Error::store("上下文授权已撤销或过期"));
                }
            }
            let state = if had_task_id { status.as_str() } else { "accepted" };
            tx.execute(
                "UPDATE collab_assignments SET status=?2,task_id=?3,updated_at=?4 WHERE id=?1",
                params![assignment_id, state, task_id, now],
            )?;
            let response = json!({
                "assignmentId": assignment_id,
                "taskId": task_id,
                "runId": run_id,
                "groupId": gid,
                "assigneeAgentId": agent,
                "title": title,
                "status": state,
                "contextBundleId": bundle
            });
            tx.execute(
                "INSERT OR IGNORE INTO collab_idempotency(idempotency_key,owner_user_id,method,response_json,created_at)
                 VALUES(?1,?2,'assignments.accept',?3,?4)",
                params![key, owner, response.to_string(), now],
            )?;
            if !had_task_id {
                emit(
                    &tx,
                    &gid,
                    "assignment.accepted",
                    json!({"group_id":gid,"assignment_id":assignment_id,"status":"accepted"}),
                    now,
                )?;
            }
            tx.commit()?;
            Ok(response)
        })?;
        if base.is_null() || base["status"] != "accepted" {
            return Ok(base);
        }
        let (messages, attachments) = self.bundle_prompt_parts(assignment_id)?;
        let prompt = format!(
            "任务：{}\n\n仅使用下列明确授权的上下文；不得把群组角色当作外部操作批准。\n{}{}",
            base["title"].as_str().unwrap_or(""),
            messages,
            attachments
        );
        base["prompt"] = json!(prompt);
        Ok(base)
    }

    fn bundle_prompt_parts(&self, assignment_id: &str) -> Result<(String, String)> {
        self.store.with(|conn| {
            let now=crate::util::now_ms();
            let bundle:String=conn.query_row("SELECT b.id FROM collab_assignments a JOIN collab_context_bundles b ON b.id=a.context_bundle_id WHERE a.id=?1 AND b.status='active' AND b.expires_at>?2",params![assignment_id,now],|r|r.get(0)).optional()?.ok_or_else(||Error::store("assignment context 已撤销或过期"))?;
            let mut mq=conn.prepare("SELECT m.sender_id,m.body FROM collab_context_items i JOIN collab_messages m ON i.item_type='message' AND m.id=i.item_id WHERE i.bundle_id=?1 ORDER BY i.ordinal")?;
            let messages=mq.query_map([&bundle],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?)))?;
            let mut text=String::new(); for row in messages { let (s,b) = row?; text.push_str(&format!("\n- {s}: {b}")); }
            let mut aq=conn.prepare("SELECT a.name FROM collab_context_items i JOIN collab_attachments a ON i.item_type='attachment' AND a.id=i.item_id WHERE i.bundle_id=?1 ORDER BY i.ordinal")?;
            let files=aq.query_map([&bundle],|r|r.get::<_,String>(0))?; let mut at=String::new(); for name in files {at.push_str(&format!("\n- 附件引用：{}",name?));}
            Ok((text,at))
        })
    }

    pub fn link_task_run(
        &self,
        owner: &str,
        assignment_id: &str,
        task_id: &str,
        run_id: &str,
    ) -> Result<bool> {
        let now = crate::util::now_ms();
        self.store.with_mut(|conn| {
            let tx = conn.transaction()?;
            let source_run_id = tx
                .query_row(
                    "SELECT run_id FROM collab_assignment_runs
                     WHERE assignment_id=?1 AND task_id=?2",
                    params![assignment_id, task_id],
                    |r| r.get::<_, String>(0),
                )
                .optional()?
                .ok_or_else(|| Error::store("Run 未按 assignment_id 建立唯一来源映射"))?;
            if source_run_id != run_id {
                return Err(Error::store("assignment_id 来源键关联到其他 runId"));
            }
            let (run_task_id, run_status): (String, String) = tx.query_row(
                "SELECT task_id,status FROM runs WHERE id=?1",
                [run_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            if run_task_id != task_id {
                return Err(Error::store("Run 与 assignment 的 taskId 不匹配"));
            }
            let assignment_status = match run_status.as_str() {
                "queued" => "accepted",
                "running" => "running",
                "waiting_user" => "waiting_user",
                "completed" => "completed",
                "failed" | "interrupted" => "failed",
                "cancelled" => "cancelled",
                _ => return Err(Error::store("Runtime Run 状态未知")),
            };
            let task_exists: i64 = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM tasks WHERE id=?1)",
                [task_id],
                |r| r.get(0),
            )?;
            if task_exists == 0 {
                return Err(Error::store("assignment 不能关联不存在的 Runtime task"));
            }
            let row = tx
                .query_row(
                    "SELECT group_id,task_id,run_id FROM collab_assignments
                     WHERE id=?1 AND created_by_user_id=?2",
                    params![assignment_id, owner],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, Option<String>>(1)?,
                            r.get::<_, Option<String>>(2)?,
                        ))
                    },
                )
                .optional()?;
            let Some((group, linked_task_id, linked_run_id)) = row else {
                return Err(Error::store("assignment 不存在"));
            };
            if linked_task_id.as_deref().is_some_and(|linked| linked != task_id) {
                return Err(Error::store("assignment 已关联到其他 taskId"));
            }
            if linked_run_id.as_deref().is_some_and(|linked| linked != run_id) {
                return Err(Error::store("assignment 已关联到其他 runId"));
            }
            let newly_linked = linked_run_id.is_none();
            tx.execute(
                "UPDATE collab_assignments
                 SET task_id=COALESCE(task_id,?2),run_id=COALESCE(run_id,?3),
                     status=CASE WHEN status IN ('pending','accepted') THEN ?4 ELSE status END,
                     updated_at=?5
                 WHERE id=?1 AND created_by_user_id=?6",
                params![assignment_id, task_id, run_id, assignment_status, now, owner],
            )?;
            if newly_linked {
                let event_type = match run_status.as_str() {
                    "queued" => "task_assignment.queued",
                    "running" => "task_assignment.running",
                    _ => "task_assignment.run_linked",
                };
                emit(
                    &tx,
                    &group,
                    event_type,
                    json!({"group_id":group,"assignment_id":assignment_id,"task_id":task_id,"run_id":run_id,"status":assignment_status,"run_status":run_status}),
                    now,
                )?;
            }
            tx.commit()?;
            Ok(newly_linked)
        })
    }

    pub fn decline_assignment(&self, owner: &str, assignment_id: &str, key: &str) -> Result<Value> {
        self.change_assignment(
            owner,
            None,
            assignment_id,
            key,
            "assignments.decline",
            "declined",
        )
    }

    pub fn cancel_assignment(
        &self,
        owner: &str,
        group_id: &str,
        assignment_id: &str,
        key: &str,
    ) -> Result<Value> {
        self.change_assignment(
            owner,
            Some(group_id),
            assignment_id,
            key,
            "assignments.cancel",
            "cancel_requested",
        )
    }

    fn change_assignment(
        &self,
        owner: &str,
        expected_group: Option<&str>,
        assignment_id: &str,
        key: &str,
        method: &str,
        status: &str,
    ) -> Result<Value> {
        if key.trim().is_empty() {
            return Err(Error::store("缺少幂等键"));
        }
        let now = crate::util::now_ms();
        let request_hash = content_hash(
            json!({"groupId":expected_group,"assignmentId":assignment_id})
                .to_string()
                .as_bytes(),
        );
        self.store.with_mut(|conn|{let tx=conn.transaction()?; if let Some((raw,hash))=tx.query_row("SELECT response_json,request_hash FROM collab_idempotency WHERE idempotency_key=?1 AND owner_user_id=?2 AND method=?3",params![key,owner,method],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?))).optional()?{if !hash.is_empty()&&hash!=request_hash{return Err(Error::store("Idempotency-Key 已用于其他 assignment"));} return Ok(serde_json::from_str(&raw).unwrap_or(Value::Null));}
            let row = tx
                .query_row(
                    "SELECT a.group_id,a.task_id,a.context_bundle_id,a.status,
                            COALESCE(a.run_id,source_run.run_id,(SELECT r2.id FROM runs r2 WHERE r2.task_id=a.task_id ORDER BY r2.created_at DESC LIMIT 1)),
                            COALESCE(linked_run.status,'')
                     FROM collab_assignments a
                     LEFT JOIN collab_assignment_runs source_run ON source_run.assignment_id=a.id
                     LEFT JOIN runs linked_run ON linked_run.id=COALESCE(a.run_id,source_run.run_id,(SELECT r2.id FROM runs r2 WHERE r2.task_id=a.task_id ORDER BY r2.created_at DESC LIMIT 1))
                     WHERE a.id=?1 AND a.created_by_user_id=?2",
                    params![assignment_id, owner],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, Option<String>>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                            r.get::<_, Option<String>>(4)?,
                            r.get::<_, String>(5)?,
                        ))
                    },
                )
                .optional()?;
            let Some((group, task_id, bundle, current, run_id, run_status)) = row else {
                return Ok(Value::Null);
            };
            if expected_group.is_some_and(|g|g!=group){return Err(Error::store("assignment 不属于指定 groupId"));}
            if status=="declined"&&current!="pending"{return Err(Error::store("仅 pending assignment 可拒绝"));}
            if status=="cancel_requested"&&matches!(current.as_str(),"completed"|"cancelled"|"declined"|"succeeded"|"failed"){return Err(Error::store("任务已终结，不能取消"));}
            let final_status=if status=="cancel_requested"&&task_id.is_none(){"cancelled"}else{status};
            tx.execute("UPDATE collab_assignments SET status=?2,cancel_idempotency_key=?3,updated_at=?4 WHERE id=?1",params![assignment_id,final_status,key,now])?;
            if matches!(final_status,"declined"|"cancelled") {tx.execute("UPDATE collab_context_bundles SET status='revoked',revoked_at=?2 WHERE id=?1",params![bundle,now])?;}
            let response=json!({"assignmentId":assignment_id,"taskId":task_id,"groupId":group,"status":final_status,"runId":run_id,"runStatus":run_status});
            tx.execute("INSERT INTO collab_idempotency(idempotency_key,owner_user_id,method,request_hash,response_json,created_at) VALUES(?1,?2,?3,?4,?5,?6)",params![key,owner,method,request_hash,response.to_string(),now])?;
            emit(&tx,&group,if final_status=="declined"{"assignment.declined"}else if final_status=="cancelled"{"assignment.cancelled"}else{"assignment.cancel_requested"},json!({"group_id":group,"assignment_id":assignment_id,"status":final_status}),now)?; tx.commit()?; Ok(response)
        })
    }

    pub fn finish_assignment_cancel(&self, assignment_id: &str) -> Result<()> {
        let now = crate::util::now_ms();
        self.store.with_mut(|conn| {
            let tx = conn.transaction()?;
            let row = tx
                .query_row(
                    "SELECT group_id,context_bundle_id,status FROM collab_assignments WHERE id=?1",
                    [assignment_id],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    },
                )
                .optional()?;
            let Some((group, bundle, status)) = row else {
                return Err(Error::store("assignment 不存在"));
            };
            if status == "cancelled" {
                return Ok(());
            }
            if status != "cancel_requested" {
                return Err(Error::store("assignment 未处于 cancel_requested"));
            }
            tx.execute(
                "UPDATE collab_assignments SET status='cancelled',updated_at=?2 WHERE id=?1",
                params![assignment_id, now],
            )?;
            tx.execute(
                "UPDATE collab_context_bundles SET status='revoked',revoked_at=?2 WHERE id=?1",
                params![bundle, now],
            )?;
            emit(
                &tx,
                &group,
                "assignment.cancelled",
                json!({"group_id":group,"assignment_id":assignment_id,"status":"cancelled"}),
                now,
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn revoke_context_for_task(&self, task_id: &str) -> Result<()> {
        let state = self.store.with(|conn| {
            Ok(conn
                .query_row("SELECT state FROM tasks WHERE id=?1", [task_id], |r| {
                    r.get::<_, String>(0)
                })
                .optional()?)
        })?;
        if let Some(state) = state {
            self.sync_task_status(task_id, &state)?;
        }
        Ok(())
    }

    pub fn sync_task_status(&self, task_id: &str, task_state: &str) -> Result<()> {
        let now = crate::util::now_ms();
        let (status, revoke) = match task_state {
            "succeeded" => ("completed", true),
            "failed" | "timed_out" | "rejected" => ("failed", true),
            "cancelled" => ("cancelled", true),
            "interrupted" | "waiting_approval" => ("waiting_user", false),
            "running" => ("running", false),
            _ => return Ok(()),
        };
        self.store.with_mut(|conn|{let tx=conn.transaction()?; let mut q=tx.prepare("SELECT id,group_id,context_bundle_id,status FROM collab_assignments WHERE task_id=?1")?; let rows=q.query_map([task_id],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,String>(3)?)))?; let items=rows.collect::<rusqlite::Result<Vec<_>>>()?; drop(q);
            for (id,group,bundle,current) in items {let next=if current=="cancel_requested"&&status=="running"{current.as_str()}else{status}; tx.execute("UPDATE collab_assignments SET status=?2,updated_at=?3 WHERE id=?1",params![id,next,now])?; if revoke {tx.execute("UPDATE collab_context_bundles SET status='revoked',revoked_at=?2 WHERE id=?1",params![bundle,now])?; emit(&tx,&group,"context.revoked",json!({"group_id":group,"assignment_id":id,"reason":"task_terminal"}),now)?;} emit(&tx,&group,"assignment.status_changed",json!({"group_id":group,"assignment_id":id,"status":next}),now)?;}
            tx.commit()?; Ok(())
        })
    }

    pub fn list_events(
        &self,
        owner: &str,
        after: i64,
        group_id: Option<&str>,
        limit: i64,
    ) -> Result<Vec<Value>> {
        let limit = limit.clamp(1, 200);
        self.store.with(|conn| { let mut q=conn.prepare("SELECT e.sequence,e.group_id,e.event_type,e.payload_json,e.created_at FROM collab_events e JOIN collab_groups g ON g.id=e.group_id WHERE g.owner_user_id=?1 AND e.sequence>?2 AND (?3 IS NULL OR e.group_id=?3) ORDER BY e.sequence LIMIT ?4")?; let rows=q.query_map(params![owner,after,group_id,limit],|r| {let raw:String=r.get(3)?;Ok(json!({"sequence":r.get::<_,i64>(0)?,"group_id":r.get::<_,String>(1)?,"type":r.get::<_,String>(2)?,"payload":serde_json::from_str::<Value>(&raw).unwrap_or(Value::Null),"created_at":r.get::<_,i64>(4)?}))})?; Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?) })
    }
}

fn emit(
    tx: &rusqlite::Transaction<'_>,
    group_id: &str,
    event_type: &str,
    payload: Value,
    now: i64,
) -> Result<()> {
    tx.execute("INSERT INTO collab_events(group_id,event_type,payload_json,created_at) VALUES(?1,?2,?3,?4)",params![group_id,event_type,payload.to_string(),now])?;
    Ok(())
}

fn content_hash(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    hex::encode(Sha256::digest(bytes))
}

fn stale_preview(reason: &str) -> Error {
    Error::store(format!("preview_stale:{reason}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        sync::{Arc, Barrier},
        thread,
    };

    fn setup() -> (Store, CollaborationService, String, String) {
        let store = Store::in_memory().expect("memory store");
        store
            .agent_register("agent-a", "助理 A")
            .expect("register agent");
        let service = CollaborationService::new(store.clone());
        let group = service
            .create_group(
                LOCAL_OWNER_ID,
                "测试群组",
                &["agent-a".into()],
                "group-create-1",
            )
            .expect("create group");
        let group_id = group["id"].as_str().expect("group id").to_string();
        let message = service
            .send_message(
                LOCAL_OWNER_ID,
                &group_id,
                "只选择这条上下文。",
                &[],
                "message-1",
            )
            .expect("send message");
        let message_id = message["messageId"]
            .as_str()
            .expect("message id")
            .to_string();
        (store, service, group_id, message_id)
    }

    fn preview(
        service: &CollaborationService,
        group: &str,
        message: &str,
        actions: &[String],
    ) -> Value {
        service
            .preview_context(
                LOCAL_OWNER_ID,
                group,
                "agent-a",
                &[message.to_string()],
                &[],
                actions,
            )
            .expect("preview context")
    }

    #[test]
    fn preview_is_only_a_bound_read_only_review_and_rejects_changed_content() {
        let (store, service, group, message) = setup();
        let requested = vec!["read_context".into(), "draft".into(), "send_email".into()];
        let view = preview(&service, &group, &message, &requested);
        assert_eq!(view["state"], "preview_only");
        assert_eq!(view["recipientAgentId"], "agent-a");
        assert_eq!(view["accessMode"], "scoped");
        assert_eq!(view["effectiveActions"], json!(["read_context", "draft"]));
        assert_eq!(view["deniedActions"], json!(["send_email"]));
        assert_eq!(view["items"][0]["access"], "read_only");
        let bundle_count: i64 = store
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT COUNT(*) FROM collab_context_bundles", [], |r| {
                        r.get(0)
                    })?,
                )
            })
            .expect("count bundles");
        assert_eq!(bundle_count, 0, "preview must not create an access bundle");

        store
            .with_mut(|conn| {
                conn.execute(
                    "UPDATE collab_messages SET body='替换过的内容' WHERE id=?1",
                    [&message],
                )?;
                Ok(())
            })
            .expect("mutate message");
        let preview_id = view["previewId"].as_str().expect("preview id");
        assert!(
            service
                .create_assignment(
                    LOCAL_OWNER_ID,
                    &group,
                    "摘要",
                    "agent-a",
                    preview_id,
                    "assignment-1",
                    None
                )
                .is_err(),
            "content changed after review must be rejected"
        );
        let bundle_count: i64 = store
            .with(|conn| {
                Ok(
                    conn.query_row("SELECT COUNT(*) FROM collab_context_bundles", [], |r| {
                        r.get(0)
                    })?,
                )
            })
            .expect("count bundles");
        assert_eq!(bundle_count, 0);
        let assignment_count: i64 = store
            .with(|conn| {
                Ok(conn.query_row("SELECT COUNT(*) FROM collab_assignments", [], |r| r.get(0))?)
            })
            .expect("count assignments");
        assert_eq!(
            assignment_count, 0,
            "changed content must not create an assignment"
        );
    }

    #[test]
    fn changed_attachment_after_preview_is_rejected_without_creating_access_bundle() {
        let (store, service, group, message) = setup();
        let attachment = "attachment-one".to_string();
        let original = b"reviewed attachment".to_vec();
        store
            .with_mut(|conn| {
                conn.execute(
                    "INSERT INTO collab_attachments(id,group_id,owner_user_id,name,media_type,content,sha256,created_at) VALUES(?1,?2,?3,'notes.txt','text/plain',?4,?5,?6)",
                    params![attachment, group, LOCAL_OWNER_ID, original, content_hash(&original), crate::util::now_ms()],
                )?;
                conn.execute(
                    "UPDATE collab_messages SET attachment_ids_json=?2 WHERE id=?1",
                    params![message, serde_json::to_string(std::slice::from_ref(&attachment)).unwrap()],
                )?;
                Ok(())
            })
            .expect("insert attachment");
        let view = service
            .preview_context(
                LOCAL_OWNER_ID,
                &group,
                "agent-a",
                &[message],
                std::slice::from_ref(&attachment),
                &["read_context".into()],
            )
            .expect("preview attachment");
        store
            .with_mut(|conn| {
                conn.execute(
                    "UPDATE collab_attachments SET content=?2 WHERE id=?1",
                    params![attachment, b"changed attachment".to_vec()],
                )?;
                Ok(())
            })
            .expect("change attachment");

        let result = service.create_assignment(
            LOCAL_OWNER_ID,
            &group,
            "摘要",
            "agent-a",
            view["previewId"].as_str().unwrap(),
            "attachment-assignment-1",
            None,
        );
        assert!(
            result.is_err(),
            "changed attachment bytes must fail preview revalidation"
        );
        let counts: (i64, i64) = store
            .with(|conn| Ok(conn.query_row("SELECT (SELECT COUNT(*) FROM collab_assignments),(SELECT COUNT(*) FROM collab_context_bundles)", [], |r| Ok((r.get(0)?, r.get(1)?)))?))
            .expect("count assignment/bundle");
        assert_eq!(
            counts,
            (0, 0),
            "a rejected preview must not create an assignment or access bundle"
        );
    }

    #[test]
    fn expired_or_narrowed_preview_is_stale_and_must_be_refreshed() {
        let (store, service, group, message) = setup();
        let expired = preview(&service, &group, &message, &["read_context".into()]);
        let expired_id = expired["previewId"].as_str().unwrap().to_string();
        store
            .with_mut(|conn| {
                conn.execute(
                    "UPDATE collab_previews SET expires_at=?2 WHERE id=?1",
                    params![expired_id, crate::util::now_ms() - 1],
                )?;
                Ok(())
            })
            .expect("expire preview");
        for _ in 0..2 {
            let error = service
                .create_assignment(
                    LOCAL_OWNER_ID,
                    &group,
                    "过期预览",
                    "agent-a",
                    &expired_id,
                    "expired-key",
                    None,
                )
                .unwrap_err();
            assert!(
                error.to_string().contains("preview_stale:"),
                "stale preview has a distinct error code: {error}"
            );
        }

        let narrowed = preview(
            &service,
            &group,
            &message,
            &["read_context".into(), "draft".into()],
        );
        let narrowed_id = narrowed["previewId"].as_str().unwrap().to_string();
        store.with_mut(|conn| {
            conn.execute("UPDATE collab_previews SET effective_actions_json='[\"read_context\"]' WHERE id=?1", [&narrowed_id])?;
            Ok(())
        }).expect("narrow current authorization");
        let error = service
            .create_assignment(
                LOCAL_OWNER_ID,
                &group,
                "权限收窄",
                "agent-a",
                &narrowed_id,
                "narrowed-key",
                None,
            )
            .unwrap_err();
        assert!(
            error.to_string().contains("preview_stale:"),
            "narrowed permissions require a fresh preview: {error}"
        );

        let fresh = preview(&service, &group, &message, &["read_context".into()]);
        let result = service
            .create_assignment(
                LOCAL_OWNER_ID,
                &group,
                "刷新预览",
                "agent-a",
                fresh["previewId"].as_str().unwrap(),
                "fresh-key",
                None,
            )
            .expect("fresh preview and new idempotency key");
        assert_eq!(result["status"], "pending");
        let counts: (i64, i64) = store.with(|conn| Ok(conn.query_row("SELECT (SELECT COUNT(*) FROM collab_assignments),(SELECT COUNT(*) FROM collab_context_bundles)", [], |r| Ok((r.get(0)?, r.get(1)?)))?)).expect("count assignment/bundle");
        assert_eq!(
            counts,
            (1, 1),
            "only fresh reviewed context may create access"
        );
    }

    #[test]
    fn assignment_create_consumes_preview_once_and_same_idempotency_key_reuses_assignment() {
        let (store, service, group, message) = setup();
        let view = preview(&service, &group, &message, &["read_context".into()]);
        let preview_id = view["previewId"].as_str().expect("preview id");
        let first = service
            .create_assignment(
                LOCAL_OWNER_ID,
                &group,
                "整理讨论",
                "agent-a",
                preview_id,
                "assignment-1",
                None,
            )
            .expect("create assignment");
        let repeated = service
            .create_assignment(
                LOCAL_OWNER_ID,
                &group,
                "整理讨论",
                "agent-a",
                preview_id,
                "assignment-1",
                None,
            )
            .expect("idempotent retry");
        assert_eq!(first["assignmentId"], repeated["assignmentId"]);
        assert_eq!(first["contextBundleId"], repeated["contextBundleId"]);
        assert!(
            service
                .create_assignment(
                    LOCAL_OWNER_ID,
                    &group,
                    "换标题",
                    "agent-a",
                    preview_id,
                    "assignment-2",
                    None
                )
                .is_err(),
            "a consumed preview cannot be replayed with another key"
        );
        assert!(
            service
                .create_assignment(
                    LOCAL_OWNER_ID,
                    &group,
                    "整理讨论",
                    "other-agent",
                    preview_id,
                    "assignment-3",
                    None
                )
                .is_err(),
            "preview cannot be rebound to a different recipient"
        );
        let counts: (i64, i64) = store
            .with(|conn| Ok(conn.query_row("SELECT (SELECT COUNT(*) FROM collab_assignments),(SELECT COUNT(*) FROM collab_context_bundles)", [], |r| Ok((r.get(0)?, r.get(1)?)))?))
            .expect("count assignment/bundle");
        assert_eq!(counts, (1, 1));
    }

    #[test]
    fn concurrent_duplicate_assignment_create_returns_one_assignment_and_bundle() {
        let (store, service, group, message) = setup();
        let view = preview(&service, &group, &message, &["read_context".into()]);
        let preview_id = view["previewId"].as_str().unwrap().to_string();
        let service = Arc::new(service);
        let barrier = Arc::new(Barrier::new(3));
        let workers = (0..2)
            .map(|_| {
                let service = Arc::clone(&service);
                let barrier = Arc::clone(&barrier);
                let group = group.clone();
                let preview_id = preview_id.clone();
                thread::spawn(move || {
                    barrier.wait();
                    service
                        .create_assignment(
                            LOCAL_OWNER_ID,
                            &group,
                            "并发摘要",
                            "agent-a",
                            &preview_id,
                            "concurrent-assignment-1",
                            None,
                        )
                        .expect("idempotent concurrent create")
                })
            })
            .collect::<Vec<_>>();
        barrier.wait();
        let results = workers
            .into_iter()
            .map(|worker| worker.join().expect("worker"))
            .collect::<Vec<_>>();
        assert_eq!(results[0]["assignmentId"], results[1]["assignmentId"]);
        let counts: (i64, i64) = store
            .with(|conn| Ok(conn.query_row("SELECT (SELECT COUNT(*) FROM collab_assignments),(SELECT COUNT(*) FROM collab_context_bundles)", [], |r| Ok((r.get(0)?, r.get(1)?)))?))
            .expect("count assignment/bundle");
        assert_eq!(
            counts,
            (1, 1),
            "duplicate concurrent submissions must create exactly one assignment/bundle"
        );
    }

    #[test]
    fn cancel_uses_assignment_id_and_is_idempotent_without_deleting_history() {
        let (_store, service, group, message) = setup();
        let view = preview(&service, &group, &message, &[]);
        let assignment = service
            .create_assignment(
                LOCAL_OWNER_ID,
                &group,
                "整理讨论",
                "agent-a",
                view["previewId"].as_str().unwrap(),
                "assignment-1",
                None,
            )
            .expect("create assignment");
        let id = assignment["assignmentId"].as_str().unwrap();
        let cancelled = service
            .cancel_assignment(LOCAL_OWNER_ID, &group, id, "cancel-1")
            .expect("cancel");
        assert_eq!(cancelled["assignmentId"], id);
        assert_eq!(cancelled["status"], "cancelled");
        let retry = service
            .cancel_assignment(LOCAL_OWNER_ID, &group, id, "cancel-1")
            .expect("idempotent cancel");
        assert_eq!(retry["assignmentId"], id);
        assert!(service
            .cancel_assignment(LOCAL_OWNER_ID, "another-group", id, "cancel-2")
            .is_err());
    }

    #[test]
    fn active_run_stays_cancel_requested_until_runtime_confirms_cancelled() {
        let (store, service, group, message) = setup();
        let view = preview(&service, &group, &message, &[]);
        let assignment = service
            .create_assignment(
                LOCAL_OWNER_ID,
                &group,
                "运行任务",
                "agent-a",
                view["previewId"].as_str().unwrap(),
                "running-assignment",
                None,
            )
            .expect("create assignment");
        let assignment_id = assignment["assignmentId"].as_str().unwrap().to_string();
        let bundle_id = assignment["contextBundleId"].as_str().unwrap().to_string();
        let task_id = "active-task";
        let run_id = "active-run";
        store
            .with_mut(|conn| {
                conn.execute("UPDATE collab_assignments SET task_id=?2,status='running' WHERE id=?1", params![assignment_id, task_id])?;
                conn.execute(
                    "INSERT INTO runs(id,task_id,status,created_at,updated_at) VALUES(?1,?2,'running',?3,?3)",
                    params![run_id, task_id, crate::util::now_ms()],
                )?;
                Ok(())
            })
            .expect("attach active run");

        let requested = service
            .cancel_assignment(LOCAL_OWNER_ID, &group, &assignment_id, "cancel-active-1")
            .expect("request cancellation");
        assert_eq!(requested["status"], "cancel_requested");
        assert_eq!(requested["runId"], run_id);
        assert_eq!(requested["runStatus"], "running");
        assert_eq!(
            service.get_group(LOCAL_OWNER_ID, &group).unwrap()["tasks"][0]["status"],
            "cancel_requested"
        );

        let retry = service
            .cancel_assignment(LOCAL_OWNER_ID, &group, &assignment_id, "cancel-active-1")
            .expect("idempotent cancellation retry");
        assert_eq!(retry, requested);
        let cancel_events: i64 = store
            .with(|conn| Ok(conn.query_row("SELECT COUNT(*) FROM collab_events WHERE group_id=?1 AND event_type='assignment.cancel_requested'", [&group], |r| r.get(0))?))
            .expect("count cancel events");
        assert_eq!(cancel_events, 1);

        service
            .sync_task_status(task_id, "running")
            .expect("still running");
        assert_eq!(
            service.get_group(LOCAL_OWNER_ID, &group).unwrap()["tasks"][0]["status"],
            "cancel_requested"
        );
        service
            .sync_task_status(task_id, "cancelled")
            .expect("server confirms stopped");
        assert_eq!(
            service.get_group(LOCAL_OWNER_ID, &group).unwrap()["tasks"][0]["status"],
            "cancelled"
        );
        let bundle_status: String = store
            .with(|conn| {
                Ok(conn.query_row(
                    "SELECT status FROM collab_context_bundles WHERE id=?1",
                    [&bundle_id],
                    |r| r.get(0),
                )?)
            })
            .expect("read bundle state");
        assert_eq!(bundle_status, "revoked");
    }
}
