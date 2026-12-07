//! 扫描并校验序列帧皮肤包（规则见 SKIN_GUIDE.md）。

use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

const KNOWN_ACTIONS: &[&str] = &[
    "idle", "blink", "pat_head", "poke_body", "lifted", "eat_meal", "drink", "snack", "remind",
    "sleep", "peek", "wave_bye", "stretch", "groom", "yawn", "loaf", "tilt", "wake", "angry",
    "full", "snack_fish", "snack_stick", "snack_cookie", "run", "jump_back", "peek_retreat",
    "peek_look_left", "peek_look_right", "peek_look_up", "peek_look_down", "talk", "tail",
    "chase_tail",
];
const FRAME_EXT: &[&str] = &["png", "webp", "svg"];
const MAX_MESSAGES: usize = 20;

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct ActionInfo {
    pub frames: Vec<String>,
    pub sheet: Option<String>,
    pub sheet_frames: u32,
    pub fps: Option<f64>,
    #[serde(rename = "loop")]
    pub looping: Option<bool>,
    /// 循环动作首次完整播放后，从第几帧（从 1 开始）开始重复
    pub loop_from: Option<u32>,
    /// 待机变体被随机选中的权重
    pub weight: Option<f64>,
}

/// idle 的变体：idle_2、idle_sit 等（下划线后只能是字母或数字）
fn is_idle_variant(name: &str) -> bool {
    name.strip_prefix("idle_")
        .is_some_and(|rest| !rest.is_empty() && rest.chars().all(|c| c.is_ascii_alphanumeric()))
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct SkinInfo {
    pub id: String,
    pub dir: String,
    pub name: String,
    pub author: Option<String>,
    pub frame_size: [u32; 2],
    pub display_width: f64,
    pub mirror: bool,
    pub hit_areas: Value,
    pub anchors: Value,
    pub actions: BTreeMap<String, ActionInfo>,
    pub preview: Option<String>,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
    /// 皮肤专属的互动按钮（显示在功能栏「互动」里）
    pub interactions: Vec<SkinExtra>,
    /// 皮肤额外提供的零食（显示在功能栏「投食」里）
    pub snacks: Vec<SkinExtra>,
    /// 隐藏内置的小鱼干 / 猫条 / 小饼干
    pub hide_default_snacks: bool,
    /// 用户敲键盘 / 点鼠标时的反应
    pub input_reactions: InputReactions,
    pub preference_key: String,
    pub owner_address: bool,
    pub default_address: String,
    pub forms: Vec<SkinForm>,
    pub idle_behaviors: Vec<IdleBehavior>,
}

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct SkinForm {
    pub id: String,
    pub label: String,
    pub icon: Option<String>,
    pub actions: BTreeMap<String, String>,
    pub input_reactions: InputReactions,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct IdleBehavior {
    pub action: String,
    pub bubble: Vec<String>,
    pub weight: f64,
    pub cooldown_ms: u32,
    pub address_variants: BTreeMap<String, AddressVariant>,
}

#[derive(Serialize, Clone)]
pub struct AddressVariant {
    pub action: String,
    pub bubble: Option<Vec<String>>,
    pub label: Option<String>,
    pub icon: Option<String>,
}

fn lines(v: Option<&Value>) -> Vec<String> {
    match v {
        Some(Value::String(t)) => vec![t.clone()],
        Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).map(String::from).collect(),
        _ => vec![],
    }
}

/// 称呼分支只引用已加载的动作；错误分支单独忽略，基础互动仍可使用。
fn parse_address_variants(item: &Value, dir: &Path, s: &mut SkinInfo) -> BTreeMap<String, AddressVariant> {
    let mut out = BTreeMap::new();
    let Some(value) = item.get("addressVariants") else { return out; };
    let Some(map) = value.as_object() else {
        s.warnings.push("addressVariants 应该是按哥哥 / 姐姐区分的对象，已忽略".into());
        return out;
    };
    for (address, v) in map {
        if !["哥哥", "姐姐"].contains(&address.as_str()) {
            s.warnings.push(format!("不支持的称呼分支「{address}」，已忽略"));
            continue;
        }
        let action = v.get("action").and_then(Value::as_str).unwrap_or("");
        if !s.actions.contains_key(action) {
            s.warnings.push(format!("称呼「{address}」的动作「{action}」不存在，已忽略这个分支"));
            continue;
        }
        let icon = v.get("icon").and_then(Value::as_str).and_then(|rel| {
            let p = dir.join(rel);
            if p.is_file() && FRAME_EXT.contains(&ext_of(&p).as_str()) {
                Some(p.to_string_lossy().into_owned())
            } else {
                s.warnings.push(format!("称呼「{address}」的图标 {rel} 找不到或格式不支持，沿用基础图标"));
                None
            }
        });
        out.insert(address.clone(), AddressVariant {
            action: action.to_string(),
            bubble: v.get("bubble").filter(|b| !b.is_null()).map(|b| lines(Some(b))),
            label: v.get("label").and_then(Value::as_str).map(str::trim)
                .filter(|label| !label.is_empty()).map(String::from),
            icon,
        });
    }
    out
}

fn parse_forms(v: &Value, dir: &Path, s: &mut SkinInfo) -> Vec<SkinForm> {
    let Some(list) = v.get("forms") else { return vec![] };
    let Some(list) = list.as_array() else {
        s.warnings.push("forms 应该是一个列表，已忽略".into());
        return vec![];
    };
    let mut out: Vec<SkinForm> = vec![];
    for item in list.iter().take(6) {
        let id = item.get("id").and_then(Value::as_str).unwrap_or("");
        let label = item.get("label").and_then(Value::as_str).unwrap_or("").trim();
        if !is_valid_name(id) || label.is_empty() || out.iter().any(|f| f.id == id) {
            s.warnings.push("形态缺少有效的 id / label，或 id 重复，已忽略".into());
            continue;
        }
        let mut actions = BTreeMap::new();
        if let Some(map) = item.get("actions").and_then(Value::as_object) {
            for (from, to) in map {
                if let Some(to) = to.as_str().filter(|to| s.actions.contains_key(*to)) {
                    if is_valid_name(from) { actions.insert(from.clone(), to.to_string()); }
                } else {
                    s.warnings.push(format!("形态「{label}」的动作映射 {from} 指向不存在的动作，已忽略"));
                }
            }
        }
        let icon = item.get("icon").and_then(Value::as_str).and_then(|rel| {
            let p = dir.join(rel);
            (p.is_file() && FRAME_EXT.contains(&ext_of(&p).as_str())).then(|| p.to_string_lossy().into_owned())
        });
        let input_reactions = InputReactions {
            keyboard: parse_input_reaction(item, "keyboard", "键盘", dir, s),
            mouse: parse_input_reaction(item, "mouse", "鼠标", dir, s),
        };
        out.push(SkinForm { id: id.to_string(), label: label.to_string(), icon, actions, input_reactions });
    }
    out
}

fn parse_idle_behaviors(v: &Value, dir: &Path, s: &mut SkinInfo) -> Vec<IdleBehavior> {
    let Some(list) = v.get("idleBehaviors") else { return vec![] };
    let Some(list) = list.as_array() else {
        s.warnings.push("idleBehaviors 应该是一个列表，已忽略".into());
        return vec![];
    };
    let mut out: Vec<IdleBehavior> = vec![];
    for item in list.iter().take(12) {
        let action = item.get("action").and_then(Value::as_str).unwrap_or("");
        if !s.actions.contains_key(action) || out.iter().any(|b| b.action == action) {
            s.warnings.push(format!("随机动作「{action}」不存在或重复，已忽略"));
            continue;
        }
        let weight = item.get("weight").and_then(Value::as_f64).unwrap_or(1.0);
        if !weight.is_finite() || weight <= 0.0 {
            s.warnings.push(format!("随机动作「{action}」的 weight 必须大于 0，已忽略"));
            continue;
        }
        out.push(IdleBehavior {
            action: action.to_string(),
            bubble: lines(item.get("bubble")),
            weight: weight.min(100.0),
            cooldown_ms: item.get("cooldown").and_then(Value::as_u64).unwrap_or(60_000).clamp(8000, 3_600_000) as u32,
            address_variants: parse_address_variants(item, dir, s),
        });
    }
    out
}

#[derive(Serialize, Clone, Default)]
pub struct InputReactions {
    pub keyboard: Option<InputReaction>,
    pub mouse: Option<InputReaction>,
}

/// 一种输入（键盘或鼠标）的反应
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct InputReaction {
    /// 叠加在角色上的「发光」图片（绝对路径）
    pub overlay: Option<String>,
    /// 输入期间循环播放的动作
    pub action: Option<String>,
    /// 停止输入后，反应再保持多少毫秒
    pub hold_ms: u32,
    /// 叠加图只在这些动作播放时显示
    pub show_during: Vec<String>,
}

fn parse_input_reaction(v: &Value, kind: &str, label: &str, dir: &Path, s: &mut SkinInfo) -> Option<InputReaction> {
    let item = v.get("inputReactions")?.get(kind)?;
    if !item.is_object() {
        s.warnings.push(format!("inputReactions.{kind} 应该是一个对象 {{ ... }}，已忽略"));
        return None;
    }
    let [fw, fh] = s.frame_size;
    let overlay = match item.get("overlay").and_then(Value::as_str) {
        Some(rel) => {
            let p = dir.join(rel);
            let ext = ext_of(&p);
            if !p.is_file() || !["png", "webp", "svg"].contains(&ext.as_str()) {
                s.warnings.push(format!("{label}反应的叠加图 {rel} 找不到或格式不支持（png / webp / svg），已忽略这张图"));
                None
            } else if ext != "svg" && !matches!(imagesize::size(&p), Ok(sz) if sz.width as u32 == fw && sz.height as u32 == fh) {
                s.warnings.push(format!("{label}反应的叠加图 {rel} 尺寸要和 frameSize（{fw}×{fh}）一样，已忽略这张图"));
                None
            } else {
                Some(p.to_string_lossy().into_owned())
            }
        }
        None => None,
    };
    let action = match item.get("action").and_then(Value::as_str) {
        Some(a) if s.actions.contains_key(a) => Some(a.to_string()),
        Some(a) => {
            s.warnings.push(format!("{label}反应用到的动作 {a} 不存在（需要 actions/{a}/ 文件夹），已忽略这个动作"));
            None
        }
        None => None,
    };
    if overlay.is_none() && action.is_none() {
        s.warnings.push(format!("{label}反应既没有可用的 overlay 也没有可用的 action，不会生效"));
        return None;
    }
    let hold_ms = item.get("hold").and_then(Value::as_u64).unwrap_or(150).clamp(0, 5000) as u32;
    let mut show_during: Vec<String> = match item.get("showDuring").and_then(Value::as_array) {
        Some(a) => a.iter().filter_map(Value::as_str).map(String::from).collect(),
        None => vec!["idle".into()],
    };
    if let Some(a) = &action {
        if !show_during.contains(a) {
            show_during.push(a.clone());
        }
    }
    Some(InputReaction { overlay, action, hold_ms, show_during })
}

/// 皮肤专属的互动或零食按钮
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct SkinExtra {
    pub id: String,
    pub label: String,
    /// 图标的绝对路径；没有就用默认图标
    pub icon: Option<String>,
    /// 点击后播放的动作（actions 里的文件夹名）
    pub action: String,
    /// 随机说的一句话（可以为空）
    pub bubble: Vec<String>,
    pub address_variants: BTreeMap<String, AddressVariant>,
}

pub const MAX_INTERACTIONS: usize = 6;
pub const MAX_EXTRA_SNACKS: usize = 3;

/// 动作名 / 按钮 id 只允许小写字母、数字和下划线
fn is_valid_name(name: &str) -> bool {
    !name.is_empty() && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

/// 解析 skin.json 里的 "interactions" 或 "snacks" 列表
fn parse_extras(v: &Value, key: &str, kind: &str, max: usize, dir: &Path, s: &mut SkinInfo) -> Vec<SkinExtra> {
    let Some(list) = v.get(key) else { return vec![] };
    let Some(list) = list.as_array() else {
        s.warnings.push(format!("skin.json 里的 \"{key}\" 应该是一个列表 [ ... ]，已忽略"));
        return vec![];
    };
    let mut out: Vec<SkinExtra> = Vec::new();
    for (i, item) in list.iter().enumerate() {
        let n = i + 1;
        let label = item.get("label").and_then(Value::as_str).unwrap_or("").trim().to_string();
        let shown = if label.is_empty() { format!("第 {n} 个{kind}") } else { format!("{kind}「{label}」") };
        if out.len() >= max {
            s.warnings.push(format!("{kind}最多 {max} 个，{shown} 及之后的已忽略"));
            break;
        }
        let action = item.get("action").and_then(Value::as_str).unwrap_or("").to_string();
        let id = item.get("id").and_then(Value::as_str).map(String::from).unwrap_or_else(|| action.clone());
        if label.is_empty() {
            s.warnings.push(format!("{shown}缺少 \"label\"（按钮上显示的名字），已忽略"));
            continue;
        }
        if !is_valid_name(&action) {
            s.warnings.push(format!("{shown}的 \"action\" 要填动作文件夹名（小写字母、数字、下划线），已忽略"));
            continue;
        }
        if !s.actions.contains_key(&action) {
            s.warnings.push(format!("{shown}用到的动作 {action} 不存在（需要 actions/{action}/ 文件夹），已忽略"));
            continue;
        }
        if !is_valid_name(&id) || out.iter().any(|e| e.id == id) {
            s.warnings.push(format!("{shown}的 \"id\" 重复或格式不对，已忽略"));
            continue;
        }
        let icon = match item.get("icon").and_then(Value::as_str) {
            Some(rel) => {
                let p = dir.join(rel);
                if p.is_file() && ["png", "webp", "svg"].contains(&ext_of(&p).as_str()) {
                    Some(p.to_string_lossy().into_owned())
                } else {
                    s.warnings.push(format!("{shown}的图标 {rel} 找不到或格式不支持（png / webp / svg），先用默认图标"));
                    None
                }
            }
            None => None,
        };
        let bubble = match item.get("bubble") {
            Some(Value::String(t)) => vec![t.clone()],
            Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).map(String::from).collect(),
            _ => vec![],
        };
        let address_variants = parse_address_variants(item, dir, s);
        out.push(SkinExtra { id, label, icon, action, bubble, address_variants });
    }
    out
}

/// 扫描若干个根目录，每个含 skin.json 的子文件夹就是一个皮肤
/// 私人发行版可指定首次启动时使用的角色；已有用户设置不受影响。
pub fn bundled_defaults(resources: &Path) -> Option<Value> {
    let config: Value = serde_json::from_str(&fs::read_to_string(resources.join("skins/defaults.json")).ok()?).ok()?;
    let key = config.get("preferenceKey")?.as_str()?;
    let skin = scan(&[resources.join("skins")]).into_iter()
        .find(|s| s.preference_key == key && s.errors.is_empty())?;
    Some(serde_json::json!({
        "name": config.get("name").and_then(Value::as_str).unwrap_or(&skin.name),
        "skin": skin.id,
        "skinKey": key
    }))
}

/// 扫描若干个根目录，每个含 skin.json 的子文件夹就是一个皮肤
pub fn scan(roots: &[PathBuf]) -> Vec<SkinInfo> {
    let mut out = Vec::new();
    let mut seen = BTreeSet::new();
    for root in roots {
        let Ok(rd) = fs::read_dir(root) else { continue };
        let mut dirs: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        dirs.sort();
        for d in dirs {
            if d.join("skin.json").is_file() {
                let skin = load(&d);
                // 用户安装的皮肤优先于仓库和应用内置的同一皮肤。
                if seen.insert(skin.preference_key.clone()) { out.push(skin); }
            }
        }
    }
    out
}

fn file_name(p: &Path) -> String {
    p.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default()
}

/// 按文件名里的数字排序（1.png < 2.png < 10.png），没有数字的按字母排
fn frame_sort_key(p: &Path) -> (u64, String) {
    let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let digits: String = stem.chars().filter(|c| c.is_ascii_digit()).collect();
    (digits.parse().unwrap_or(u64::MAX), stem)
}

fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

fn push_limited(list: &mut Vec<String>, msg: String) {
    if list.len() < MAX_MESSAGES {
        list.push(msg);
    } else if list.len() == MAX_MESSAGES {
        list.push("……还有更多问题，先修好上面这些吧".into());
    }
}

pub fn load(dir: &Path) -> SkinInfo {
    let dir_str = dir.to_string_lossy().into_owned();
    let mut s = SkinInfo {
        id: dir_str.clone(),
        preference_key: dir_str.clone(),
        default_address: "姐姐".into(),
        dir: dir_str,
        name: file_name(dir),
        display_width: 200.0,
        mirror: true,
        ..Default::default()
    };

    let text = match fs::read_to_string(dir.join("skin.json")) {
        Ok(t) => t,
        Err(e) => {
            s.errors.push(format!("读不到 skin.json：{e}"));
            return s;
        }
    };
    let v: Value = match serde_json::from_str(&text) {
        Ok(v) => v,
        Err(e) => {
            s.errors.push(format!(
                "skin.json 格式有误（第 {} 行第 {} 列附近）。常见原因：漏了逗号、多了逗号、用了中文引号。",
                e.line(),
                e.column()
            ));
            return s;
        }
    };

    match v.get("name").and_then(Value::as_str) {
        Some(n) if !n.trim().is_empty() => s.name = n.to_string(),
        _ => s.errors.push("skin.json 缺少 \"name\"（皮肤名字）".into()),
    }
    s.author = v.get("author").and_then(Value::as_str).map(String::from);

    let fs_ok = v
        .get("frameSize")
        .and_then(Value::as_array)
        .filter(|a| a.len() == 2)
        .and_then(|a| Some([a[0].as_u64()? as u32, a[1].as_u64()? as u32]));
    match fs_ok {
        Some(size) if size[0] > 0 && size[1] > 0 => s.frame_size = size,
        _ => {
            s.errors.push("skin.json 缺少 \"frameSize\"，或格式不对（应该像 [400, 400]）".into());
            return s;
        }
    }
    let [fw, fh] = s.frame_size;
    if fw > 1024 || fh > 1024 {
        s.warnings.push(format!("帧尺寸 {fw}×{fh} 偏大，建议不超过 512×512，否则会占用较多内存"));
    }

    s.display_width = v.get("displayWidth").and_then(Value::as_f64).unwrap_or(200.0).clamp(60.0, 600.0);
    s.mirror = v.get("mirror").and_then(Value::as_bool).unwrap_or(true);
    s.hit_areas = v.get("hitAreas").cloned().unwrap_or(Value::Null);
    s.anchors = v.get("anchors").cloned().unwrap_or(Value::Null);
    let preview = dir.join("preview.png");
    if preview.is_file() {
        s.preview = Some(preview.to_string_lossy().into_owned());
    }

    let cfg = v.get("actions").and_then(Value::as_object).cloned().unwrap_or_default();
    let actions_dir = dir.join("actions");
    let Ok(rd) = fs::read_dir(&actions_dir) else {
        s.errors.push("找不到 actions 文件夹（图片要放在 actions/动作名/ 里）".into());
        return s;
    };
    let mut entries: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
    entries.sort();

    for path in entries {
        let fname = file_name(&path);
        if fname.starts_with('.') {
            continue;
        }
        if path.is_dir() {
            let name = fname;
            let mut frames: Vec<PathBuf> = fs::read_dir(&path)
                .map(|rd| rd.flatten().map(|e| e.path()).collect())
                .unwrap_or_default();
            if frames.iter().any(|p| ext_of(p) == "gif") {
                s.warnings.push(format!("{name} 里有 GIF 图片，GIF 不被支持（边缘会有锯齿），请改用 PNG"));
            }
            frames.retain(|p| p.is_file() && FRAME_EXT.contains(&ext_of(p).as_str()));
            frames.sort_by_key(|p| frame_sort_key(p));
            if frames.is_empty() {
                s.warnings.push(format!("动作 {name} 的文件夹里没有图片（支持 png / webp / svg），已忽略"));
                continue;
            }
            for f in &frames {
                if ext_of(f) == "svg" {
                    continue;
                }
                match imagesize::size(f) {
                    Ok(sz) if sz.width as u32 == fw && sz.height as u32 == fh => {}
                    Ok(sz) => push_limited(
                        &mut s.errors,
                        format!("{name}/{} 的尺寸是 {}×{}，和 frameSize（{fw}×{fh}）不一致", file_name(f), sz.width, sz.height),
                    ),
                    Err(_) => push_limited(&mut s.errors, format!("{name}/{} 无法读取，可能文件已损坏", file_name(f))),
                }
            }
            let c = cfg.get(&name);
            s.actions.insert(
                name,
                ActionInfo {
                    frames: frames.iter().map(|p| p.to_string_lossy().into_owned()).collect(),
                    fps: c.and_then(|c| c.get("fps")).and_then(Value::as_f64),
                    looping: c.and_then(|c| c.get("loop")).and_then(Value::as_bool),
                    weight: c.and_then(|c| c.get("weight")).and_then(Value::as_f64),
                    ..Default::default()
                },
            );
        } else if path.is_file() && ["png", "webp"].contains(&ext_of(&path).as_str()) {
            // 横向精灵图：actions/<动作名>.png
            let name = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let c = cfg.get(&name);
            let is_sheet = c.and_then(|c| c.get("sheet")).and_then(Value::as_bool).unwrap_or(false);
            let n = c.and_then(|c| c.get("frames")).and_then(Value::as_u64).unwrap_or(0) as u32;
            if !is_sheet || n == 0 {
                s.warnings.push(format!(
                    "actions/{fname} 看起来是一张精灵图，但 skin.json 里没有为 {name} 写 \"sheet\": true 和 \"frames\": 帧数"
                ));
                continue;
            }
            match imagesize::size(&path) {
                Ok(sz) if sz.width as u32 == fw * n && sz.height as u32 == fh => {}
                Ok(sz) => push_limited(
                    &mut s.errors,
                    format!(
                        "精灵图 {fname} 的尺寸是 {}×{}，按 {n} 帧、每帧 {fw}×{fh} 计算应该是 {}×{fh}",
                        sz.width,
                        sz.height,
                        fw * n
                    ),
                ),
                Err(_) => push_limited(&mut s.errors, format!("{fname} 无法读取，可能文件已损坏")),
            }
            s.actions.insert(
                name,
                ActionInfo {
                    sheet: Some(path.to_string_lossy().into_owned()),
                    sheet_frames: n,
                    fps: c.and_then(|c| c.get("fps")).and_then(Value::as_f64),
                    looping: c.and_then(|c| c.get("loop")).and_then(Value::as_bool),
                    weight: c.and_then(|c| c.get("weight")).and_then(Value::as_f64),
                    ..Default::default()
                },
            );
        }
    }

    for (name, action) in &mut s.actions {
        let Some(raw) = cfg.get(name).and_then(|c| c.get("loopFrom")) else { continue; };
        let count = if action.sheet.is_some() { action.sheet_frames as u64 } else { action.frames.len() as u64 };
        match raw.as_u64().filter(|n| (1..=count).contains(n)) {
            Some(n) => action.loop_from = Some(n as u32),
            None => s.warnings.push(format!("动作 {name} 的 loopFrom 必须是 1–{count} 的整数（帧序号从 1 开始）；已忽略")),
        }
    }
    if !s.actions.contains_key("idle") {
        s.errors.insert(0, "找不到必需的动作 idle（需要 actions/idle/ 文件夹，至少放 1 张图）".into());
    }
    s.interactions = parse_extras(&v, "interactions", "专属互动", MAX_INTERACTIONS, dir, &mut s);
    s.snacks = parse_extras(&v, "snacks", "零食", MAX_EXTRA_SNACKS, dir, &mut s);
    s.hide_default_snacks = v.get("hideDefaultSnacks").and_then(Value::as_bool).unwrap_or(false);
    s.input_reactions = InputReactions {
        keyboard: parse_input_reaction(&v, "keyboard", "键盘", dir, &mut s),
        mouse: parse_input_reaction(&v, "mouse", "鼠标", dir, &mut s),
    };
    s.preference_key = v.get("preferenceKey").and_then(Value::as_str)
        .filter(|key| is_valid_name(key)).unwrap_or(&s.id).to_string();
    s.owner_address = v.get("ownerAddress").and_then(Value::as_bool).unwrap_or(false);
    s.default_address = match v.get("defaultAddress").and_then(Value::as_str) {
        Some("哥哥") => "哥哥",
        _ => "姐姐",
    }.to_string();
    s.forms = parse_forms(&v, dir, &mut s);
    s.idle_behaviors = parse_idle_behaviors(&v, dir, &mut s);

    let mut used: Vec<String> = s.interactions.iter().chain(s.snacks.iter()).map(|e| e.action.clone()).collect();
    for extra in s.interactions.iter().chain(s.snacks.iter()) {
        used.extend(extra.address_variants.values().map(|v| v.action.clone()));
    }
    for r in [&s.input_reactions.keyboard, &s.input_reactions.mouse].into_iter().flatten() {
        used.extend(r.action.clone());
    }
    for f in &s.forms {
        used.extend(f.actions.values().cloned());
        for r in [&f.input_reactions.keyboard, &f.input_reactions.mouse].into_iter().flatten() {
            used.extend(r.action.clone());
        }
    }
    used.extend(s.idle_behaviors.iter().map(|b| b.action.clone()));
    for behavior in &s.idle_behaviors {
        used.extend(behavior.address_variants.values().map(|v| v.action.clone()));
    }
    for name in s.actions.keys() {
        if !KNOWN_ACTIONS.contains(&name.as_str()) && !is_idle_variant(name) && !used.contains(name) {
            s.warnings.push(format!(
                "不认识的动作名「{name}」，它不会被用到（拼写有误？或者忘了在 interactions / snacks 里用它？）"
            ));
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::{is_idle_variant, load, scan};
    use std::path::Path;

    #[test]
    fn idle_variant_names() {
        assert!(is_idle_variant("idle_2"));
        assert!(is_idle_variant("idle_sit"));
        assert!(!is_idle_variant("idle"));
        assert!(!is_idle_variant("idle_"));
        assert!(!is_idle_variant("idle_two-b"));
        assert!(!is_idle_variant("idler"));
    }

    #[test]
    fn example_skin_extras() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../skins/example-sprite");
        let s = load(&dir);
        assert!(s.errors.is_empty(), "errors: {:?}", s.errors);
        assert!(s.warnings.is_empty(), "warnings: {:?}", s.warnings);
        assert_eq!(s.interactions.len(), 1);
        assert_eq!(s.snacks.len(), 1);
        assert!(s.interactions[0].icon.is_some());
        let kb = s.input_reactions.keyboard.as_ref().expect("keyboard reaction");
        assert!(kb.overlay.is_some());
        assert_eq!(kb.show_during, vec!["idle".to_string()]);
        assert!(s.input_reactions.mouse.as_ref().and_then(|m| m.overlay.as_ref()).is_some());
    }

    fn fixture(config: serde_json::Value) -> std::path::PathBuf {
        // 用计数器区分：并行测试可能在同一微秒启动，时间戳会撞名
        static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!("pet-skin-{}-{}", std::process::id(),
            NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
        for name in ["idle", "blink", "keyboard_idle", "keyboard_blink", "typing", "mousing", "beg_snack"] {
            std::fs::create_dir_all(dir.join("actions").join(name)).unwrap();
            std::fs::write(dir.join("actions").join(name).join("001.svg"),
                r#"<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"/>"#).unwrap();
        }
        let mut v = serde_json::json!({
            "name": "测试猫", "frameSize": [400,400],
            "interactions": [{"action":"beg_snack", "label":"讨零食"}]
        });
        for (key, value) in config.as_object().unwrap() { v[key] = value.clone(); }
        std::fs::write(dir.join("skin.json"), v.to_string()).unwrap();
        dir
    }

    #[test]
    fn forms_and_automatic_bubbles_are_validated() {
        let dir = fixture(serde_json::json!({
            "preferenceKey":"test_cat", "ownerAddress":true, "defaultAddress":"哥哥",
            "forms":[
                {"id":"companion","label":"陪伴"},
                {"id":"keyboard","label":"键鼠","actions":{"idle":"keyboard_idle","blink":"keyboard_blink"},
                 "inputReactions":{"keyboard":{"action":"typing","hold":650},"mouse":{"action":"mousing"}}},
                {"id":"keyboard","label":"重复"},
                {"id":"bad","label":"无效映射","actions":{"idle":"missing"}}
            ],
            "idleBehaviors":[
                {"action":"beg_snack","bubble":"{address}，要吃零食！","weight":3,"cooldown":90000},
                {"action":"missing"},{"action":"beg_snack"}
            ]
        }));
        let s = load(&dir);
        assert!(s.errors.is_empty(), "{:?}", s.errors);
        assert_eq!(s.preference_key,"test_cat");
        assert!(s.owner_address);
        assert_eq!(s.default_address,"哥哥");
        assert_eq!(s.forms.len(),3);
        assert_eq!(s.forms[1].actions["idle"],"keyboard_idle");
        assert!(s.forms[0].input_reactions.keyboard.is_none());
        assert_eq!(s.forms[1].input_reactions.keyboard.as_ref().unwrap().hold_ms,650);
        assert!(s.forms[2].actions.is_empty());
        assert_eq!(s.idle_behaviors.len(),1);
        assert_eq!(s.idle_behaviors[0].bubble,vec!["{address}，要吃零食！"]);
        assert_eq!(s.idle_behaviors[0].cooldown_ms,90000);
        assert!(!s.warnings.iter().any(|w| w.contains("不认识的动作名「keyboard_idle」")));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn random_behavior_bounds_and_duplicate_skins() {
        let dir = fixture(serde_json::json!({
            "preferenceKey":"same_cat",
            "idleBehaviors":[{"action":"beg_snack","weight":-1},{"action":"typing","weight":999,"cooldown":1}]
        }));
        let s=load(&dir);
        assert_eq!(s.idle_behaviors.len(),1);
        assert_eq!(s.idle_behaviors[0].weight,100.0);
        assert_eq!(s.idle_behaviors[0].cooldown_ms,8000);
        // 两个根目录发现同一个皮肤时，只保留优先级更高的一份。
        let parent=dir.parent().unwrap().to_path_buf();
        let unique=scan(&[parent.clone(),parent]);
        assert_eq!(unique.iter().filter(|s| s.preference_key=="same_cat").count(),1);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn loop_from_is_validated() {
        let dir=fixture(serde_json::json!({"actions":{
            "idle":{"loopFrom":1},
            "keyboard_idle":{"loopFrom":3},
            "typing":{"loopFrom":0},
            "mousing":{"loopFrom":"2"}
        }}));
        let s=load(&dir);
        assert_eq!(s.actions["idle"].loop_from,Some(1));
        for name in ["keyboard_idle","typing","mousing"] {
            assert!(s.actions[name].loop_from.is_none());
            assert!(s.warnings.iter().any(|w|w.contains(name)&&w.contains("loopFrom")));
        }
        let json=serde_json::to_value(&s).unwrap();
        assert_eq!(json["actions"]["idle"]["loopFrom"],1);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn private_pangpang_pack_when_present() {
        let dir=Path::new(env!("CARGO_MANIFEST_DIR")).join("../skins/private/pangpang");
        if !dir.join("skin.json").is_file() { return; } // 公共仓库不包含私人美术。
        let s=load(&dir);
        assert!(s.errors.is_empty(), "errors: {:?}",s.errors);
        assert!(s.warnings.is_empty(), "warnings: {:?}",s.warnings);
        for name in super::KNOWN_ACTIONS { assert!(s.actions.contains_key(*name), "missing {name}"); }
        assert_eq!(s.actions.len(),48);
        assert_eq!(s.forms.len(),2);
        assert_eq!(s.interactions.len(),6);
        assert_eq!(s.snacks.len(),3);
        assert_eq!(s.idle_behaviors.len(),6);
        assert!(s.input_reactions.keyboard.is_none());
    }

    #[test]
    fn address_variants_validate_and_register_actions() {
        let dir = fixture(serde_json::json!({
            "ownerAddress":true,
            "interactions":[{"id":"greet","label":"打招呼","action":"idle",
                "bubble":["基础台词"],"addressVariants":{
                    "姐姐":{"action":"typing","label":"和姐姐挥手","bubble":["姐姐好呀～"]},
                    "哥哥":{"action":"mousing","label":"和哥哥击掌","bubble":[]}
                }}],
            "idleBehaviors":[{"action":"idle","cooldown":180000,"addressVariants":{
                "哥哥":{"action":"beg_snack"},"姐姐":{"action":"missing"},"其他":{"action":"idle"}
            }}]
        }));
        let s=load(&dir);
        assert!(s.errors.is_empty(), "{:?}",s.errors);
        let variants=&s.interactions[0].address_variants;
        assert_eq!(variants.len(),2);
        assert_eq!(variants["哥哥"].action,"mousing");
        assert_eq!(variants["哥哥"].bubble,Some(vec![]));
        assert_eq!(variants["姐姐"].label.as_deref(),Some("和姐姐挥手"));
        assert_eq!(s.idle_behaviors[0].address_variants.len(),1);
        assert!(s.idle_behaviors[0].address_variants["哥哥"].bubble.is_none());
        assert_eq!(s.idle_behaviors[0].cooldown_ms,180000);
        assert!(!s.warnings.iter().any(|w| w.contains("不认识的动作名「beg_snack」")));
        assert!(s.warnings.iter().any(|w|w.contains("missing")));
        assert!(s.warnings.iter().any(|w|w.contains("其他")));
        let serialized=serde_json::to_value(&s).unwrap();
        assert_eq!(serialized["interactions"][0]["addressVariants"]["哥哥"]["action"],"mousing");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn bundled_defaults_resolve_installation_path() {
        let dir = fixture(serde_json::json!({"preferenceKey":"packaged_cat"}));
        let resources = dir.with_extension("resources");
        std::fs::create_dir_all(resources.join("skins")).unwrap();
        let installed = resources.join("skins").join("cat");
        std::fs::rename(&dir, &installed).unwrap();
        let defaults = resources.join("skins/defaults.json");
        std::fs::write(&defaults, r#"{"name":"胖胖","preferenceKey":"packaged_cat"}"#).unwrap();
        let result = super::bundled_defaults(&resources).unwrap();
        assert_eq!(result["name"], "胖胖");
        assert_eq!(result["skin"], installed.to_string_lossy().as_ref());
        assert_eq!(result["skinKey"], "packaged_cat");
        std::fs::write(&defaults, r#"{"name":"胖胖","preferenceKey":"missing"}"#).unwrap();
        assert!(super::bundled_defaults(&resources).is_none());
        std::fs::remove_dir_all(resources).unwrap();
    }
}
