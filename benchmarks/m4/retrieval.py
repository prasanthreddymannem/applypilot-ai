"""Evaluate the first three ranked examples on a fixed fictional candidate."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from screening import review

EXAMPLES = [
    (
        "Reliability",
        "I restored checkout after a bad deployment by rolling back a release and coordinating the incident review.",
        [
            "Tell me about handling downtime.",
            "How have you recovered a production service?",
            "When did you reverse a risky change?",
            "Give an example of handling an outage.",
        ],
    ),
    (
        "Performance",
        "I reduced PostgreSQL query latency by 35% with a composite index and checked the execution plan.",
        [
            "How have you tuned relational databases?",
            "How did you speed up SQL reads?",
            "What did you do about slow queries?",
            "Describe an improvement in response time.",
        ],
    ),
    (
        "Mentoring",
        "I coached two junior developers through weekly code reviews and pair programming.",
        [
            "How have you helped new engineers grow?",
            "Tell me about providing feedback to a teammate.",
            "How do you mentor colleagues?",
            "Describe a time you paired with a less experienced developer.",
        ],
    ),
    (
        "Testing",
        "I wrote pytest integration tests for the billing API and added regression checks to CI.",
        [
            "How do you prevent bugs from coming back?",
            "Describe automating API tests.",
            "How did you improve test coverage?",
            "What Python testing tools have you used?",
        ],
    ),
    (
        "Delivery",
        "I packaged a payment worker in Docker and deployed the container to AWS ECS.",
        [
            "How did you ship a containerized service?",
            "Describe your cloud deployment experience.",
            "Which AWS services have you used?",
            "How did you deploy a background job?",
        ],
    ),
    (
        "Observability",
        "I created Grafana dashboards and Prometheus alerts for queue depth and payment failures.",
        [
            "How do you monitor a distributed system?",
            "Describe a dashboard you built.",
            "Tell me about configuring alerts.",
            "How did you detect a queue backlog?",
        ],
    ),
    (
        "Migration",
        "I reconciled database records during a MySQL to PostgreSQL migration led by a teammate.",
        [
            "How did you check data integrity during a migration?",
            "Who led your database move?",
            "What was your role in moving between databases?",
            "Describe validating migrated records.",
        ],
    ),
    (
        "Collaboration",
        "I negotiated a revised launch date with product and design after clarifying scope with stakeholders.",
        [
            "Describe navigating a deadline conflict.",
            "How have you worked with product managers?",
            "How did you communicate a schedule change?",
            "Tell me about aligning stakeholders.",
        ],
    ),
    (
        "Documentation",
        "I created an onboarding guide and documented local setup for new hires.",
        [
            "How did you help new joiners get started?",
            "Describe technical writing you have done.",
            "What did you do to improve onboarding?",
            "How do colleagues set up the development environment?",
        ],
    ),
    (
        "Efficiency",
        "I identified unused cloud instances. Our team reduced infrastructure spending by 20%.",
        [
            "How did your team lower costs?",
            "What did you personally contribute to cloud savings?",
            "How have you cut infrastructure expenses?",
            "Describe identifying wasted resources.",
        ],
    ),
]

if __name__ == "__main__":
    bank = {
        name: {
            "id": name,
            "version": 1,
            "title": name,
            "kind": "Story",
            "details": details,
            "context": "",
            "outcome": "",
            "end": "",
        }
        for name, details, _ in EXAMPLES
    }
    job = {
        "role": "Backend Software Engineer",
        "requirements": [
            {"text": text}
            for text in (
                "Reliable services",
                "Production troubleshooting",
                "SQL",
                "Team collaboration",
                "Cloud deployment",
            )
        ],
    }
    hits = first = total = 0
    for name, _, questions in EXAMPLES:
        for question in questions:
            result = review(question, job, {}, bank)
            candidates = [r["id"] for r in result["evidence"][:3]]
            total += 1
            first += candidates[:1] == [name]
            hits += name in candidates
            if name not in candidates:
                print("Miss", name, question, candidates)
    print(
        "MiniLM",
        result["semantic"],
        "top one",
        first,
        "top three",
        hits,
        "questions",
        total,
    )
