"""
Central place to convert a User ORM object into the public-facing shape.

Using one function everywhere a user is serialized for someone else to view
guarantees privacy settings (like hiding last-seen) are respected consistently
across search results, chat participant lists, and message senders.
"""
from app.models.user import User
from app.schemas.user import UserPublic


def user_to_public(user: User) -> UserPublic:
    hide_presence = user.last_seen_visibility == "nobody"
    return UserPublic(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        status_text=user.status_text,
        is_online=False if hide_presence else user.is_online,
        last_seen=None if hide_presence else user.last_seen,
    )
