//! Linear issues, through Linear's GraphQL API with the person's own key.

use reqwest::header::AUTHORIZATION;
use serde_json::{Map, Value, json};

use super::{Label, Listed, PAGE, Page, Query, color, http, ticket_text};

const API: &str = "https://api.linear.app/graphql";
const MAX_LABELS: usize = 250;
/// A team key or issue id as Linear writes them: letters, digits and dashes.
const MAX_ID: usize = 40;

fn id_ok(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_ID
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

async fn ask(key: &str, query: &str, variables: Value) -> Result<Value, String> {
    let client = http::client()?;
    let request = client
        .post(API)
        .header(AUTHORIZATION, key)
        .json(&json!({ "query": query, "variables": variables }));
    let mut answer = http::json(request, "Linear").await?;
    if let Some(said) = answer["errors"][0]["message"].as_str() {
        return Err(format!(
            "Linear said: {}",
            said.chars().take(200).collect::<String>()
        ));
    }
    Ok(answer["data"].take())
}

/// Whose key it is, to show beside it.
pub async fn me(key: &str) -> Result<String, String> {
    let data = ask(key, "query { viewer { displayName name } }", json!({})).await?;
    let viewer = &data["viewer"];
    viewer["displayName"]
        .as_str()
        .or_else(|| viewer["name"].as_str())
        .map(str::to_owned)
        .ok_or_else(|| "Linear didn't say whose key this is".into())
}

fn team_filter(team: Option<&str>) -> Result<Option<Value>, String> {
    match team.map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) if !id_ok(t) => Err(format!("{t:?} isn't a Linear team key")),
        Some(t) => Ok(Some(json!({ "key": { "eqIgnoreCase": t } }))),
        None => Ok(None),
    }
}

/// Open issues that match: not done or cancelled, in the repo's team when it names one.
fn filter(team: Option<&str>, q: &Query) -> Result<Value, String> {
    let mut f = Map::new();
    f.insert(
        "state".into(),
        json!({ "type": { "nin": ["completed", "canceled"] } }),
    );
    if let Some(team) = team_filter(team)? {
        f.insert("team".into(), team);
    }
    if q.mine {
        f.insert("assignee".into(), json!({ "isMe": { "eq": true } }));
    }
    if let Some(label) = &q.label {
        f.insert(
            "labels".into(),
            json!({ "some": { "name": { "eqIgnoreCase": label } } }),
        );
    }
    if let Some(search) = &q.search {
        f.insert("title".into(), json!({ "containsIgnoreCase": search }));
    }
    Ok(Value::Object(f))
}

const LIST: &str = "query($filter: IssueFilter, $first: Int) {
  issues(filter: $filter, first: $first, orderBy: updatedAt) {
    nodes {
      identifier title url updatedAt priority priorityLabel
      state { name }
      labels { nodes { name color } }
      assignee { displayName }
      creator { displayName }
      comments { nodes { id } }
    }
    pageInfo { hasNextPage }
  }
}";

fn label_of(v: &Value) -> Option<Label> {
    Some(Label {
        name: v["name"].as_str()?.to_owned(),
        color: color(v["color"].as_str()),
    })
}

fn listed_of(v: &Value) -> Option<Listed> {
    let name = |p: &Value| p["displayName"].as_str().map(str::to_owned);
    Some(Listed {
        source: "linear",
        key: v["identifier"].as_str()?.to_owned(),
        title: v["title"].as_str()?.to_owned(),
        status: v["state"]["name"].as_str().map(str::to_owned),
        // Linear's 0 is "No priority".
        priority: (v["priority"].as_u64() != Some(0))
            .then(|| v["priorityLabel"].as_str().map(str::to_owned))
            .flatten(),
        labels: v["labels"]["nodes"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(label_of)
            .collect(),
        assignees: name(&v["assignee"]).into_iter().collect(),
        author: name(&v["creator"]),
        comments: v["comments"]["nodes"].as_array().map(|c| c.len() as u64),
        updated: v["updatedAt"].as_str().map(str::to_owned),
        url: v["url"].as_str().map(str::to_owned),
    })
}

fn page_of(data: &Value) -> Page {
    let issues = &data["issues"];
    let tickets = issues["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(listed_of)
        .collect();
    Page::of(
        tickets,
        issues["pageInfo"]["hasNextPage"].as_bool().unwrap_or(false),
    )
}

pub async fn list(key: &str, team: Option<&str>, q: &Query) -> Result<Page, String> {
    let data = ask(
        key,
        LIST,
        json!({ "filter": filter(team, q)?, "first": PAGE }),
    )
    .await?;
    Ok(page_of(&data))
}

pub async fn labels(key: &str, team: Option<&str>) -> Result<Vec<Label>, String> {
    // Workspace labels belong to no team, so they come too.
    let filter = match team_filter(team)? {
        Some(team) => json!({ "or": [{ "team": team }, { "team": { "null": true } }] }),
        None => json!({}),
    };
    let query = "query($filter: IssueLabelFilter, $first: Int) { issueLabels(filter: $filter, first: $first) { nodes { name color } } }";
    let data = ask(key, query, json!({ "filter": filter, "first": MAX_LABELS })).await?;
    let mut all: Vec<Label> = data["issueLabels"]["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(label_of)
        .collect();
    all.sort_by_key(|l| l.name.to_lowercase());
    all.dedup_by(|a, b| a.name.eq_ignore_ascii_case(&b.name));
    Ok(all)
}

fn text_of(data: &Value) -> Result<String, String> {
    let issue = &data["issue"];
    let title = issue["title"]
        .as_str()
        .ok_or("Linear sent an issue with no title")?;
    let comments: Vec<(String, String)> = issue["comments"]["nodes"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|c| {
            let who = c["user"]["displayName"]
                .as_str()
                .unwrap_or("someone")
                .to_owned();
            (who, c["body"].as_str().unwrap_or("").to_owned())
        })
        .collect();
    Ok(ticket_text(
        title,
        issue["description"].as_str().unwrap_or(""),
        &comments,
    ))
}

pub async fn text(key: &str, id: &str) -> Result<String, String> {
    if !id_ok(id) {
        return Err(format!("{id:?} isn't a Linear issue id"));
    }
    let query = "query($id: String!) { issue(id: $id) { title description comments { nodes { body createdAt user { displayName } } } } }";
    text_of(&ask(key, query, json!({ "id": id })).await?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn queries_become_filters() {
        let q = Query {
            search: Some("export".into()),
            mine: true,
            label: Some("bug".into()),
        };
        let f = filter(Some("ENG"), &q).unwrap();
        assert_eq!(f["team"]["key"]["eqIgnoreCase"], "ENG");
        assert_eq!(f["assignee"]["isMe"]["eq"], true);
        assert_eq!(f["labels"]["some"]["name"]["eqIgnoreCase"], "bug");
        assert_eq!(f["title"]["containsIgnoreCase"], "export");
        let plain = filter(None, &Query::default()).unwrap();
        assert!(plain.get("team").is_none() && plain.get("assignee").is_none());
        assert!(filter(Some("ENG\"}"), &Query::default()).is_err());
    }

    #[test]
    fn answers_become_a_page() {
        let data = json!({ "issues": {
            "nodes": [
                { "identifier": "ENG-412", "title": "Export times out", "url": "https://linear.app/a/issue/ENG-412",
                  "updatedAt": "2026-12-20T10:00:00Z", "priority": 2, "priorityLabel": "High",
                  "state": { "name": "In Progress" }, "labels": { "nodes": [{ "name": "bug", "color": "#eb5757" }] },
                  "assignee": { "displayName": "cydo" }, "creator": { "displayName": "sam" },
                  "comments": { "nodes": [{ "id": "1" }] } },
                { "identifier": "ENG-5", "title": "No priority", "priority": 0, "priorityLabel": "No priority", "assignee": null },
                { "title": "no id" }
            ],
            "pageInfo": { "hasNextPage": true }
        }});
        let page = page_of(&data);
        assert!(page.more);
        assert_eq!(page.tickets.len(), 2);
        let t = &page.tickets[0];
        assert_eq!(
            (t.key.as_str(), t.status.as_deref(), t.priority.as_deref()),
            ("ENG-412", Some("In Progress"), Some("High"))
        );
        assert_eq!(t.labels[0].color.as_deref(), Some("eb5757"));
        assert_eq!(
            (t.assignees.as_slice(), t.comments),
            (["cydo".to_owned()].as_slice(), Some(1))
        );
        assert_eq!(
            (
                page.tickets[1].priority.as_deref(),
                page.tickets[1].assignees.len()
            ),
            (None, 0)
        );
    }

    #[test]
    fn an_issue_reads_with_its_comments() {
        let data = json!({ "issue": { "title": "Export", "description": "It hangs.",
            "comments": { "nodes": [{ "body": "Me too", "user": { "displayName": "sam" } }] } } });
        assert_eq!(
            text_of(&data).unwrap(),
            "# Export\n\nIt hangs.\n\n## Comment from sam\n\nMe too\n"
        );
        assert!(text_of(&json!({ "issue": null })).is_err());
    }
}
