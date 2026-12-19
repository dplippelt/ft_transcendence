from app.game.game_simulation import GameSimulation
from app.schemas.game import PlayerRole

HOST, GUEST = 1, 2


def make_game() -> GameSimulation:
    game = GameSimulation("test-game")
    game.host_user_id = HOST
    return game


def test_host_is_knight_guest_is_soldier():
    game = make_game()
    game.connect_player(HOST)
    game.connect_player(GUEST)

    assert game.players[HOST].role is PlayerRole.KNIGHT
    assert game.players[GUEST].role is PlayerRole.SOLDIER


def test_host_is_knight_when_guest_connects_first():
    game = make_game()
    game.connect_player(GUEST)
    game.connect_player(HOST)

    assert game.players[HOST].role is PlayerRole.KNIGHT
    assert game.players[GUEST].role is PlayerRole.SOLDIER


def test_reconnecting_player_keeps_their_role():
    game = make_game()
    game.connect_player(HOST)
    game.connect_player(GUEST)

    game.disconnect_player(HOST)
    game.connect_player(HOST)

    assert game.players[HOST].role is PlayerRole.KNIGHT
    assert game.players[GUEST].role is PlayerRole.SOLDIER


def test_roles_survive_next_level():
    game = make_game()
    game.connect_player(HOST)
    game.connect_player(GUEST)

    game._next_level()

    assert game.players[HOST].role is PlayerRole.KNIGHT
    assert game.players[GUEST].role is PlayerRole.SOLDIER
