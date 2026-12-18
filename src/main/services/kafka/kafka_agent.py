import json
import sys
from typing import Any


REQUIRED_FIELDS = ("order_id", "status")
ALLOWED_STATUSES = {"created", "paid", "shipped", "cancelled"}


def inspect_topic(topic: str, messages: list[dict[str, Any]]) -> dict[str, Any]:
    findings = []
    partitions = set()

    for message in messages:
        key = str(message.get("key", ""))
        offset = message.get("offset", -1)
        partition = message.get("partition", -1)
        value = message.get("value")
        partitions.add(partition)

        if not isinstance(value, dict):
            findings.append(
                {
                    "code": "INVALID_VALUE",
                    "severity": "error",
                    "message": "Message value must be a JSON object.",
                    "record_key": key,
                    "offset": offset,
                }
            )
            continue

        for field in REQUIRED_FIELDS:
            if not value.get(field):
                findings.append(
                    {
                        "code": "MISSING_REQUIRED_FIELD",
                        "severity": "error",
                        "message": f"Required field '{field}' is missing or empty.",
                        "record_key": key,
                        "offset": offset,
                    }
                )

        status = value.get("status")
        if status and (
            not isinstance(status, str) or status not in ALLOWED_STATUSES
        ):
            findings.append(
                {
                    "code": "UNKNOWN_STATUS",
                    "severity": "warning",
                    "message": f"Unexpected order status '{status}'.",
                    "record_key": key,
                    "offset": offset,
                }
            )

    return {
        "tool": "inspect_kafka_topic",
        "topic": topic,
        "records_inspected": len(messages),
        "partitions_seen": sorted(partitions),
        "findings": findings,
    }


def run_agent(request: dict[str, Any]) -> dict[str, Any]:
    goal = request.get("goal")
    topic = request.get("topic")
    messages = request.get("messages")
    if not isinstance(goal, str) or not goal.strip():
        raise ValueError("'goal' must be a non-empty string.")
    if not isinstance(topic, str) or not topic.strip():
        raise ValueError("'topic' must be a non-empty string.")
    if not isinstance(messages, list):
        raise ValueError("'messages' must be a list.")
    for message in messages:
        if not isinstance(message, dict):
            raise ValueError("Every message must be a JSON object.")
        if not isinstance(message.get("key"), str):
            raise ValueError("Every message must have a string 'key'.")
        for field in ("partition", "offset"):
            field_value = message.get(field)
            if not isinstance(field_value, int) or isinstance(field_value, bool):
                raise ValueError(f"Every message must have an integer '{field}'.")
            if field_value < 0:
                raise ValueError(f"Every message must have a non-negative '{field}'.")

    # The planner selects a read-only inspection tool for this supported QA goal.
    plan = [f"Inspect topic '{topic}' for required order fields and valid statuses."]
    tool_result = inspect_topic(topic, messages)
    findings = tool_result["findings"]
    status = "issues_found" if findings else "passed"
    summary = (
        f"Inspected {len(messages)} record(s) in '{topic}'; "
        f"found {len(findings)} quality issue(s)."
    )

    return {
        "status": status,
        "goal": goal,
        "topic": topic,
        "plan": plan,
        "tool_results": [
            {
                "tool": tool_result["tool"],
                "records_inspected": tool_result["records_inspected"],
                "partitions_seen": tool_result["partitions_seen"],
            }
        ],
        "findings": findings,
        "summary": summary,
    }


def main() -> None:
    try:
        request = json.load(sys.stdin)
        if not isinstance(request, dict):
            raise ValueError("Input must be a JSON object.")
        print(json.dumps(run_agent(request)))
    except (json.JSONDecodeError, ValueError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
