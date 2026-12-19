import { Link } from "react-router-dom";
import LegalPage, { CONTACT_URL, type ILegalSection } from "./LegalPage";
import { RoutePath } from "../../utils/utils";
import styles from "./Legal.module.scss";

export const LAST_UPDATED = "19 December 2026";

const sections: ILegalSection[] = [
	{
		heading: "Who we are",
		body: (
			<div className={styles.paragraph}>
				Math Crawler is a free browser game made by the Math Crawler team as a student project
				(ft_transcendence) at Codam. We are responsible for the personal data described here.
				You can reach us by opening an issue in our <a className={styles.link} href={CONTACT_URL} target="_blank" rel="noreferrer">GitHub repository</a>.
			</div>
		),
	},
	{
		heading: "What data we collect",
		body: (
			<>
				<div className={styles.paragraph}>You can play single-player from the landing page without an account. In that case we only process the technical data listed below. If you create an account, we store:</div>
				<ul>
					<li><strong>Account details:</strong> your username, display name and email address. Your password is never stored as such, only as a one-way Argon2 hash.</li>
					<li><strong>Google sign-in (optional):</strong> if you sign in with Google, link your Google account, or use it to confirm your identity for two-factor authentication, we receive your Google account ID, verified email address, name and profile picture URL. We do not request access to your Gmail, contacts, files or other Google services, and we do not keep Google's access tokens.</li>
					<li><strong>Avatar:</strong> the image you upload (JPEG, PNG or WebP, up to 2 MB). The file is stored as you upload it, including any metadata it contains.</li>
					<li><strong>Two-factor authentication (optional):</strong> an encrypted secret for your authenticator app and hashed recovery codes.</li>
					<li><strong>Social activity:</strong> friend requests and friendships, direct messages with friends (including when they were read), lobbies you join, lobby chat messages and lobby invitations.</li>
					<li><strong>Technical data:</strong> server logs with your IP address, the requested page or API path and the time, plus short-lived connection tickets used to open secure real-time connections.</li>
				</ul>
			</>
		),
	},
	{
		heading: "How we use your data",
		body: (
			<>
				<ul>
					<li>To create your account, log you in and keep it secure (password check, optional two-factor authentication, and limiting login attempts per IP address).</li>
					<li>To show your profile to other players and to run friends, chat, lobbies, invitations and multiplayer games.</li>
					<li>To find and fix errors and abuse, using the server logs.</li>
				</ul>
				<div className={styles.paragraph}>We do not show ads, sell your data, build profiles, or use analytics or tracking tools. We send no emails.</div>
				<div className={styles.paragraph}>Under the GDPR, we may only process your data if we have a legal basis for it. Ours are:</div>
				<ul>
					<li><strong>To provide the service you signed up for</strong> (contract, Article 6(1)(b) GDPR): your account, profile, friends, chat, lobbies and multiplayer games.</li>
					<li><strong>Our legitimate interest</strong> (Article 6(1)(f) GDPR): keeping the service secure and finding errors and abuse, using server logs and limiting login attempts per IP address, and showing the site in its intended fonts.</li>
				</ul>
				<div className={styles.paragraph}>
					You need to give us an email address, username and password (or sign in with Google) to create an account. Without them
					we cannot create one, but you can still play single-player without an account. We do not make automated decisions about you.
				</div>
			</>
		),
	},
	{
		heading: "What other people can see",
		body: (
			<ul>
				<li>Your username, display name and avatar are visible to other players, for example in friend searches, lobbies and chats. Uploaded avatar images can be opened by anyone who has their link, without logging in.</li>
				<li>Open lobbies, with their names and members, are shown to all connected players.</li>
				<li>Direct messages are visible only to you and the friend you are chatting with. Lobby chat is visible to everyone in that lobby.</li>
			</ul>
		),
	},
	{
		heading: "Third parties",
		body: (
			<>
				<ul>
					<li><strong>Google sign-in:</strong> if you use Google sign-in, you are redirected to Google, which handles the sign-in under its own privacy policy.</li>
					<li><strong>Google Fonts:</strong> some of our fonts load from Google's servers, so your browser sends your IP address to Google.</li>
					<li><strong>Google profile pictures:</strong> if your avatar comes from your Google account, your browser loads it from Google.</li>
				</ul>
				<div className={styles.paragraph}>
					Google is based in the United States, so this data may be processed outside the European Union. Google is certified under
					the EU-US Data Privacy Framework, which the European Commission recognises as offering adequate protection.
				</div>
				<div className={styles.paragraph}>We share your data with no one else.</div>
			</>
		),
	},
	{
		heading: "Cookies and browser storage",
		body: (
			<>
				<div className={styles.paragraph}>
					We use one strictly necessary cookie, <code>google_oauth_flow</code>, only while you sign in with Google. It holds a
					random identifier that links your browser to that sign-in, cannot be read by JavaScript, is only sent over HTTPS,
					and expires after 10 minutes. It is not used for tracking, advertising or keeping you logged in.
				</div>
				<div className={styles.paragraph}>
					We use your browser's local storage for your login token (valid for three hours by default),
					unsent chat drafts (cleared when you log out or your session expires) and your game settings, such as the operators you selected.
					This data stays on your device.
				</div>
			</>
		),
	},
	{
		heading: "How long we keep your data",
		body: (
			<>
				<ul>
					<li>Account data, friendships and direct messages are kept for as long as your account exists and are deleted when you delete it (see below). Nothing is deleted automatically before that.</li>
					<li>Lobby chat messages are deleted when the lobby closes.</li>
					<li>Connection tickets expire after 30 seconds and lobby invitations after 10 minutes.</li>
					<li>Google sign-in data expires after 10 minutes and can be used only once. We store only hashes of it.</li>
					<li>Server logs are not deleted automatically. They are kept until the server is reset.</li>
					<li>Login attempt counts per IP address are kept in memory for one minute and are never saved.</li>
					<li>Removing a friend ends the friendship but does not delete your earlier messages with them.</li>
					<li>Unlinking your Google account removes the link but keeps the name and picture already taken from it, unless you change them.</li>
				</ul>
					<div className={styles.paragraph}><strong>Deleting your account.</strong> You can delete your account yourself on your profile page. This is permanent and cannot be undone. When you delete it:</div>
					<ul>
						<li>Your account details are deleted: your username, display name, email address, password hash and any linked Google account.</li>
						<li>Your avatar and two-factor authentication data are deleted.</li>
						<li>Your friendships and friend requests, both sent and received, are deleted.</li>
						<li>All direct messages you sent or received are deleted, so they also disappear for the friends you chatted with.</li>
						<li>You leave any lobby you are in, and your lobby chat messages and lobby invitations are deleted.</li>
						<li>You are logged out on all devices.</li>
						<li>Your username and email address can be used again for a new account.</li>
					</ul>
					<div className={styles.paragraph}>
						Deleting your account does not remove server logs that contain your IP address. They are kept until the server is reset.
					</div>
			</>
		),
	},
	{
		heading: "Children",
		body: (
			<>
				<div className={styles.paragraph}>
					Math Crawler is meant for players aged 13 and older. If you are under 16, ask a parent or guardian for permission
					before you create an account.
				</div>
				<div className={styles.paragraph}>
					We do not knowingly collect personal data from children under 13. If you are a parent or guardian and believe your
					child has created an account, contact us and we will delete it. Single-player without an account stores no account data.
				</div>
			</>
		),
	},
	{
		heading: "Your rights",
		body: (
			<div className={styles.paragraph}>
				Under the GDPR you have the right to see the data we hold about you and to correct it, delete it, get a copy of it,
				restrict how we use it, or object to how we use it. You can change your username, display name, avatar and password, and delete your account, yourself on your profile page. For
				everything else, including a copy of your data, contact us through the link above. There is no self-service export yet.
				We answer requests within one month.
				You also have the right to complain to a data protection authority, such as the Dutch Autoriteit Persoonsgegevens.
			</div>
		),
	},
	{
		heading: "Security",
		body: (
			<div className={styles.paragraph}>
				All traffic between your browser and Math Crawler, including chat, lobbies and multiplayer games, is encrypted with HTTPS.
				We hash passwords with Argon2, encrypt two-factor secrets, use short-lived single-use tickets for real-time connections,
				and keep sensitive URL parameters out of our server logs. No system is perfectly secure, and Math Crawler is a student
				project, so please use a password you don't use anywhere else.
			</div>
		),
	},
	{
		heading: "Changes to this policy",
		body: (
			<div className={styles.paragraph}>
				If we change how we handle your data, we will update this page and the date at the top. See also our <Link className={styles.link} to={RoutePath.terms}>Terms of Service</Link>.
			</div>
		),
	},
];

function Intro()
{
  return (
    <div className={styles.paragraph}>
      This policy explains what personal data Math Crawler collects, why, who can see it, and what you can do about it.
    </div>
  );
}

export default function PrivacyPolicy()
{
	return (
		<LegalPage
			title="PRIVACY POLICY"
			lastUpdated={LAST_UPDATED}
			intro={<Intro />}
			sections={sections}
		/>
	);
}
