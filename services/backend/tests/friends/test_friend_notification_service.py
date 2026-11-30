from unittest.mock import Mock, call

import pytest

from app.services import friend_notification_service


@pytest.fixture
def mock_notify_safely(monkeypatch):
    notification = Mock(return_value=True)

    monkeypatch.setattr(
        friend_notification_service.connection_manager,
        "notify_safely",
        notification,
    )

    return notification


@pytest.mark.parametrize(("notify", "message_type"), [
    (friend_notification_service.notify_friend_requests_changed, "friend_requests_changed"),
    (friend_notification_service.notify_friendship_changed, "friendship_changed"),
])
def test_friend_notifications_notify_both_users(mock_notify_safely, notify, message_type):
    # Act
    notify({1, 2})

    # Assert
    assert mock_notify_safely.call_count == 2
    mock_notify_safely.assert_has_calls(
        [
            call(1, message_type, dict),
            call(2, message_type, dict),
        ],
        any_order=True,
    )


def test_friend_notification_with_empty_set_does_nothing(
    mock_notify_safely,
):
    # Act
    friend_notification_service.notify_friend_requests_changed(set())

    # Assert
    mock_notify_safely.assert_not_called()


def test_friend_notification_continues_after_failed_delivery(
    mock_notify_safely,
):
    # Arrange
    mock_notify_safely.side_effect = [False, True]

    # Act
    friend_notification_service.notify_friendship_changed({1, 2})

    # Assert
    assert mock_notify_safely.call_count == 2
    mock_notify_safely.assert_has_calls(
        [
            call(1, "friendship_changed", dict),
            call(2, "friendship_changed", dict),
        ],
        any_order=True,
    )
