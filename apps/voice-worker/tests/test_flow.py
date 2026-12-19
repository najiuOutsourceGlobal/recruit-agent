from pathlib import Path

import pytest

from recruit_worker.flow import DONE, Flow, FlowError, load_scripts_dir

SCRIPTS = load_scripts_dir(Path(__file__).parents[3] / "scripts")


def ctx(**candidate):
    return {
        "time_of_day": "afternoon",
        "candidate": {"first_name": "Chiamaka", "applied_role": "customer_service_representative", **candidate},
        "role": {"title": "Customer Service Representative"},
        "site": {"city": "Abuja", "address": "Plot 1 Demo Street"},
        "training": {"duration": "a few weeks", "start_time": "10am", "start_date": "Monday 12 January"},
    }


def hr(**candidate):
    return Flow(SCRIPTS["hr-interview-scheduling"], ctx(**candidate))


def test_greeting_discloses_ai_word_for_word():
    flow = hr()
    text = flow.spoken_text()
    assert "an AI assistant calling from Outsource Global Technologies Limited" in text
    assert "Am I speaking to Chiamaka?" in text
    assert flow.step().waits_for_candidate


def test_branch_for_customer_service_applicants():
    flow = hr()
    step = flow.advance("confirmed")
    assert step.id == "purpose"
    assert "your application for the position of Customer Service Representative" in step.lines[0]
    assert step.auto_advances
    assert flow.advance(DONE).id == "location"


def test_branch_for_other_role_applicants():
    flow = hr(applied_role="sales")
    step = flow.advance("confirmed")
    assert "We have an opening" in step.lines[0]
    assert set(step.transitions) == {"yes", "no"}
    assert flow.advance("no").id == "close_not_interested"


def test_cannot_skip_required_answers():
    flow = hr()
    flow.advance("confirmed")
    flow.advance(DONE)
    with pytest.raises(FlowError, match="record location"):
        flow.advance(DONE)
    flow.record("location", "Abuja")
    assert flow.advance(DONE).id == "skills"


def test_rejects_invalid_outcomes_and_tools():
    flow = hr()
    with pytest.raises(FlowError, match="not valid"):
        flow.advance("booked")
    with pytest.raises(FlowError, match="not available"):
        flow.check_tool("book_interview")


def test_rejects_wrong_answer_types():
    flow = hr()
    for outcome in ["confirmed", DONE]:
        flow.advance(outcome)
    flow.record("location", "Kaduna")
    flow.advance(DONE)
    with pytest.raises(FlowError, match="true or false"):
        flow.record("has_core_skills", "maybe")


def test_full_happy_path_ends_with_booking_disposition():
    flow = hr()
    flow.advance("confirmed")
    flow.advance(DONE)
    flow.record("location", "Abuja")
    flow.advance(DONE)
    flow.record("has_core_skills", True)
    flow.advance(DONE)
    flow.advance(DONE)  # background has no required fields
    step = flow.step()
    assert "Monday to Friday at 10am" in step.lines[0]
    flow.record("accepts_training", True)
    flow.advance("yes")
    flow.check_tool("book_interview")
    flow.advance("booked")
    flow.check_tool("send_interview_invite")
    step = flow.advance("documents_missing")
    assert "WAEC or NECO" in step.lines[0]
    step = flow.advance(DONE)
    assert "Plot 1 Demo Street, Abuja" in step.lines[0]
    flow.advance(DONE)
    flow.advance("none")
    assert flow.finish() == "interview_booked"
    assert flow.history[-1] == "close"


def test_transfer_ends_the_flow():
    flow = hr()
    flow.current = "questions"
    assert flow.advance("transfer") is None
    assert flow.ended_with == "transfer"


def test_missing_data_is_refused_not_spoken():
    c = ctx()
    c["site"]["address"] = ""
    flow = Flow(SCRIPTS["hr-interview-scheduling"], c)
    flow.current = "what_to_bring"
    with pytest.raises(FlowError, match="site.address"):
        flow.step()


def test_bootcamp_notice():
    flow = Flow(SCRIPTS["bootcamp-notice"], ctx())
    step = flow.advance("confirmed")
    assert "begin on Monday 12 January" in step.lines[0]
    assert step.auto_advances
    step = flow.advance(DONE)
    assert step.waits_for_candidate
    flow.advance("none")
    assert flow.finish() == "notified"


def test_instructions_name_allowed_outcomes():
    flow = hr()
    text = flow.instructions()
    assert "confirmed" in text and "wrong_person" in text
    assert "Never claim to be human" in text


def test_instructions_offer_a_recruiter_before_transferring():
    text = hr().instructions()
    # Honest when there is no approved answer, instead of guessing.
    assert "say honestly that you don't know" in text
    # Asking for a person transfers straight away; everything else is offered first.
    assert "asks to speak to a person, call transfer_to_recruiter straight away" in text
    assert "Would you like me to connect you" in text
    offer_line = next(line for line in text.splitlines() if "one of these applies" in line)
    assert "pay_question" in offer_line and "asks_for_human" not in offer_line


def test_instructions_discourage_repeating():
    text = hr().instructions()
    assert "Never repeat or rephrase anything you have already said" in text
    assert "When you call advance, say nothing else" in text
