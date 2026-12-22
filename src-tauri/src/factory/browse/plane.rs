//! Plane work items, through Plane's API with the person's own key. Plane runs wherever the
//! team put it, so its address, workspace and project come from the repo's factory settings.

use serde::Serialize;
use serde_json::Value;

use super::{Label, Listed, PAGE, Page, Query, color, http, plain_text, ticket_text};
use crate::factory::config::Config;

const MAX_ADDRESS: usize = 300;
const MAX_SLUG: usize = 100;
const MAX_PROJECT: usize = 12;
/// Plane hands back at most this many per request; the picker filters what comes.
const PER_REQUEST: usize = 100;
const _: () = assert!(PAGE <= PER_REQUEST);
const DONE_GROUPS: [&str; 2] = ["completed", "cancelled"];
const KEY_HEADER: &str = "X-API-Key";

/// Where a repo's tickets live in Plane.
#[derive(Debug, PartialEq)]
pub struct Place {
    address: String,
    workspace: String,
    /// The project's identifier, the `MAITTY` in `MAITTY-12`.
    project: String,
}

/// Plane's address without a trailing slash, refusing anything that isn't one.
pub fn address(raw: Option<&str>) -> Result<String, String> {
    let url = raw.map(str::trim).unwrap_or("").trim_end_matches('/');
    let web = url.starts_with("https://") || url.starts_with("http://");
    let plain = !url
        .chars()
        .any(|c| c.is_whitespace() || c.is_control() || matches!(c, '?' | '#'));
    if !web || !plain || url.len() > MAX_ADDRESS {
        return Err(
            "Plane's address must be a web address such as https://plane.example.com".into(),
        );
    }
    Ok(url.to_owned())
}

/// The workspace's name as it is in Plane's web addresses, refusing anything else.
fn workspace_of(raw: Option<&str>) -> Result<String, String> {
    let workspace = raw.unwrap_or("").trim().to_owned();
    let slug = workspace
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '-' | '_'));
    if workspace.is_empty() || workspace.len() > MAX_SLUG || !slug {
        return Err(
            "set the Plane workspace (the name in its web address) in the factory settings".into(),
        );
    }
    Ok(workspace)
}

impl Place {
    pub fn of(cfg: &Config) -> Result<Place, String> {
        Place::new(
            cfg.plane_url.as_deref(),
            cfg.workspace.as_deref(),
            cfg.project.as_deref(),
        )
    }

    /// A project in a workspace on a Plane address, each checked as the settings are.
    pub fn new(
        address_text: Option<&str>,
        workspace: Option<&str>,
        project: Option<&str>,
    ) -> Result<Place, String> {
        let address = address(address_text)?;
        let workspace = workspace_of(workspace)?;
        let project = project.unwrap_or("").trim().to_ascii_uppercase();
        if project.is_empty()
            || project.len() > MAX_PROJECT
            || !project.chars().all(|c| c.is_ascii_alphanumeric())
        {
            return Err(
                "set the Plane project's identifier, such as ENG, in the factory settings".into(),
            );
        }
        Ok(Place {
            address,
            workspace,
            project,
        })
    }

    fn api(&self, path: &str) -> String {
        format!(
            "{}/api/v1/workspaces/{}/{path}",
            self.address, self.workspace
        )
    }

    fn browse(&self, key: &str) -> String {
        format!("{}/{}/browse/{key}/", self.address, self.workspace)
    }
}

async fn get(key: &str, url: &str) -> Result<Value, String> {
    let request = http::client()?.get(url).header(KEY_HEADER, key);
    http::json(request, "Plane").await
}

/// Plane answers a list either bare or as a page of `results`.
fn results(v: &Value) -> &[Value] {
    v["results"]
        .as_array()
        .or_else(|| v.as_array())
        .map_or(&[], Vec::as_slice)
}

pub async fn me(key: &str, address: &str) -> Result<String, String> {
    let me = get(key, &format!("{address}/api/v1/users/me/")).await?;
    me["display_name"]
        .as_str()
        .or_else(|| me["first_name"].as_str())
        .map(str::to_owned)
        .ok_or_else(|| "Plane didn't say whose key this is".into())
}

/// A project the key can see, by the identifier its tickets start with.
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub identifier: String,
    pub name: String,
}

fn projects_of(all: &Value) -> Vec<Project> {
    let mut out: Vec<Project> = results(all)
        .iter()
        .filter_map(|p| {
            let identifier = p["identifier"].as_str()?.trim().to_ascii_uppercase();
            let plain = !identifier.is_empty()
                && identifier.len() <= MAX_PROJECT
                && identifier.chars().all(|c| c.is_ascii_alphanumeric());
            plain.then(|| Project {
                name: p["name"].as_str().unwrap_or(&identifier).to_owned(),
                identifier,
            })
        })
        .collect();
    out.sort_by_key(|p| p.name.to_lowercase());
    out
}

/// Every project in a workspace that the key can see.
pub async fn projects(
    key: &str,
    address_text: &str,
    workspace: &str,
) -> Result<Vec<Project>, String> {
    let url = format!(
        "{}/api/v1/workspaces/{}/projects/",
        address(Some(address_text))?,
        workspace_of(Some(workspace))?
    );
    Ok(projects_of(&get(key, &url).await?))
}

async fn project_id(key: &str, place: &Place) -> Result<String, String> {
    let projects = get(key, &place.api("projects/")).await?;
    results(&projects)
        .iter()
        .find(|p| {
            p["identifier"]
                .as_str()
                .is_some_and(|i| i.eq_ignore_ascii_case(&place.project))
        })
        .and_then(|p| p["id"].as_str())
        .map(str::to_owned)
        .ok_or_else(|| {
            format!(
                "Plane has no project {} in {} that this key can see",
                place.project, place.workspace
            )
        })
}

fn label_of(v: &Value) -> Option<Label> {
    Some(Label {
        name: v["name"].as_str()?.to_owned(),
        color: color(v["color"].as_str()),
    })
}

fn listed_of(v: &Value, place: &Place) -> Option<Listed> {
    let key = format!("{}-{}", place.project, v["sequence_id"].as_u64()?);
    Some(Listed {
        source: "plane",
        title: v["name"].as_str()?.to_owned(),
        status: v["state"]["name"].as_str().map(str::to_owned),
        status_type: v["state"]["group"].as_str().map(str::to_owned),
        priority: v["priority"]
            .as_str()
            .filter(|p| *p != "none")
            .map(str::to_owned),
        labels: v["labels"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(label_of)
            .collect(),
        assignees: v["assignees"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a["display_name"].as_str().map(str::to_owned))
            .collect(),
        updated: v["updated_at"].as_str().map(str::to_owned),
        url: Some(place.browse(&key)),
        key,
        ..Listed::default()
    })
}

/// Whether an item belongs in the list: still open, and matching what was asked.
fn wanted(v: &Value, q: &Query, me: Option<&str>, place: &Place) -> bool {
    let open = !v["state"]["group"]
        .as_str()
        .is_some_and(|g| DONE_GROUPS.contains(&g));
    let mine = me.is_none_or(|me| {
        v["assignees"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|a| a["id"].as_str() == Some(me) || a.as_str() == Some(me))
    });
    let label = q.label.as_deref().is_none_or(|want| {
        v["labels"].as_array().into_iter().flatten().any(|l| {
            l["name"]
                .as_str()
                .is_some_and(|n| n.eq_ignore_ascii_case(want))
        })
    });
    let search = q.search.as_deref().is_none_or(|words| {
        let words = words.to_lowercase();
        let name = v["name"].as_str().unwrap_or("").to_lowercase();
        let key = v["sequence_id"]
            .as_u64()
            .map(|n| format!("{}-{n}", place.project).to_lowercase());
        name.contains(&words) || key.is_some_and(|k| k == words)
    });
    open && mine && label && search
}

fn page_of(items: &Value, q: &Query, me: Option<&str>, place: &Place) -> Page {
    let tickets = results(items)
        .iter()
        .filter(|v| wanted(v, q, me, place))
        .filter_map(|v| listed_of(v, place))
        .collect();
    Page::of(
        tickets,
        items["next_page_results"].as_bool().unwrap_or(false),
    )
}

pub async fn list(key: &str, place: &Place, q: &Query) -> Result<Page, String> {
    let pid = project_id(key, place).await?;
    let me = if q.mine {
        let me = get(key, &format!("{}/api/v1/users/me/", place.address)).await?;
        Some(
            me["id"]
                .as_str()
                .ok_or("Plane didn't say who this key belongs to")?
                .to_owned(),
        )
    } else {
        None
    };
    let path = format!(
        "projects/{pid}/work-items/?expand=state,labels,assignees&order_by=-updated_at&per_page={PER_REQUEST}"
    );
    let items = get(key, &place.api(&path)).await?;
    Ok(page_of(&items, q, me.as_deref(), place))
}

pub async fn labels(key: &str, place: &Place) -> Result<Vec<Label>, String> {
    let pid = project_id(key, place).await?;
    let all = get(key, &place.api(&format!("projects/{pid}/labels/"))).await?;
    Ok(results(&all).iter().filter_map(label_of).collect())
}

/// `ENG-12` for this repo's project, as Plane wants it in an address.
fn checked_key(place: &Place, ticket: &str) -> Result<String, String> {
    let upper = ticket.trim().to_ascii_uppercase();
    match upper.rsplit_once('-') {
        Some((project, n))
            if project == place.project
                && !n.is_empty()
                && n.chars().all(|c| c.is_ascii_digit()) =>
        {
            Ok(upper)
        }
        _ => Err(format!("{ticket:?} isn't a {} ticket", place.project)),
    }
}

fn body_of(v: &Value, stripped: &str, html: &str) -> String {
    match v[stripped].as_str().filter(|s| !s.trim().is_empty()) {
        Some(text) => text.to_owned(),
        None => plain_text(v[html].as_str().unwrap_or("")),
    }
}

pub async fn text(key: &str, place: &Place, ticket: &str) -> Result<String, String> {
    let ticket = checked_key(place, ticket)?;
    let item = get(key, &place.api(&format!("work-items/{ticket}/"))).await?;
    let title = item["name"]
        .as_str()
        .ok_or("Plane sent a work item with no name")?;
    let comments = match (item["project"].as_str(), item["id"].as_str()) {
        (Some(pid), Some(id)) => get(
            key,
            &place.api(&format!("projects/{pid}/work-items/{id}/comments/")),
        )
        .await
        .map(|all| {
            results(&all)
                .iter()
                .map(|c| {
                    let who = c["actor_detail"]["display_name"]
                        .as_str()
                        .unwrap_or("someone")
                        .to_owned();
                    (who, body_of(c, "comment_stripped", "comment_html"))
                })
                .collect()
        })
        .unwrap_or_default(),
        _ => Vec::new(),
    };
    Ok(ticket_text(
        title,
        &body_of(&item, "description_stripped", "description_html"),
        &comments,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn place() -> Place {
        Place {
            address: "http://plane.local".into(),
            workspace: "ideayard".into(),
            project: "ENG".into(),
        }
    }

    #[test]
    fn settings_become_a_place() {
        let cfg = Config {
            plane_url: Some(" https://plane.example.com/ ".into()),
            workspace: Some("acme".into()),
            project: Some("eng".into()),
            ..crate::factory::tickets::tests::cfg("plane")
        };
        let p = Place::of(&cfg).unwrap();
        assert_eq!(
            p.api("projects/"),
            "https://plane.example.com/api/v1/workspaces/acme/projects/"
        );
        assert_eq!(
            p.browse("ENG-4"),
            "https://plane.example.com/acme/browse/ENG-4/"
        );
        assert!(address(Some("ftp://x")).is_err());
        assert!(address(Some("https://x/?a=b")).is_err());
        assert!(
            Place::of(&Config {
                workspace: Some("../x".into()),
                ..cfg
            })
            .is_err()
        );
    }

    #[test]
    fn items_are_filtered_and_listed() {
        let items = json!({ "next_page_results": false, "results": [
            { "sequence_id": 4, "name": "Export times out", "priority": "high", "updated_at": "2026-12-20T10:00:00Z",
              "state": { "name": "Todo", "group": "unstarted" }, "labels": [{ "name": "Bug", "color": "#ff0000" }],
              "assignees": [{ "id": "me", "display_name": "cydo" }] },
            { "sequence_id": 5, "name": "Shipped thing", "state": { "name": "Done", "group": "completed" } },
            { "sequence_id": 6, "name": "Someone else's export", "priority": "none", "assignees": [{ "id": "sam" }] }
        ]});
        let all = page_of(&items, &Query::default(), None, &place());
        assert_eq!(
            all.tickets
                .iter()
                .map(|t| t.key.as_str())
                .collect::<Vec<_>>(),
            ["ENG-4", "ENG-6"]
        );
        let t = &all.tickets[0];
        assert_eq!(
            (t.status.as_deref(), t.priority.as_deref()),
            (Some("Todo"), Some("high"))
        );
        assert_eq!(
            t.url.as_deref(),
            Some("http://plane.local/ideayard/browse/ENG-4/")
        );
        assert_eq!(all.tickets[1].priority, None);
        let mine = page_of(
            &items,
            &Query {
                mine: true,
                ..Query::default()
            },
            Some("me"),
            &place(),
        );
        assert_eq!(mine.tickets.len(), 1);
        let bug = page_of(
            &items,
            &Query {
                label: Some("bug".into()),
                ..Query::default()
            },
            None,
            &place(),
        );
        assert_eq!(bug.tickets.len(), 1);
        let found = page_of(
            &items,
            &Query {
                search: Some("eng-6".into()),
                ..Query::default()
            },
            None,
            &place(),
        );
        assert_eq!(found.tickets[0].key, "ENG-6");
    }

    #[test]
    fn workspaces_list_their_projects_by_name() {
        let all = json!({ "results": [
            { "identifier": "web", "name": "Website" },
            { "identifier": "ENG", "name": "api" },
            { "identifier": "../x", "name": "Odd" },
            { "name": "No identifier" }
        ]});
        let projects = projects_of(&all);
        assert_eq!(
            projects
                .iter()
                .map(|p| (p.identifier.as_str(), p.name.as_str()))
                .collect::<Vec<_>>(),
            [("ENG", "api"), ("WEB", "Website")]
        );
        assert!(Place::new(Some("https://plane.x"), Some("acme"), Some("ENG")).is_ok());
        assert!(Place::new(Some("https://plane.x"), Some("Acme Co"), Some("ENG")).is_err());
    }

    #[test]
    fn keys_must_be_this_project() {
        assert_eq!(checked_key(&place(), "eng-12").unwrap(), "ENG-12");
        assert!(checked_key(&place(), "OPS-12").is_err());
        assert!(checked_key(&place(), "ENG-1/../x").is_err());
    }

    #[test]
    fn bodies_fall_back_to_rich_text() {
        let v = json!({ "description_stripped": "", "description_html": "<p>Hi &amp; bye</p>" });
        assert_eq!(
            body_of(&v, "description_stripped", "description_html"),
            "Hi & bye"
        );
    }
}
