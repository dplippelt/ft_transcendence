import { Link } from "react-router-dom";
import LegalPage, { CONTACT_URL, type ILegalSection } from "./LegalPage";
import { RoutePath } from "../../utils/utils";
import styles from "./Legal.module.scss";

export const LAST_UPDATED = "06 December 2026";

const sections: ILegalSection[] = [
	{
		heading: "Acceptance",
		body: (
			<div className={styles.paragraph}>
				By playing Math Crawler or creating an account, you agree to these terms. Our <Link className={styles.link} to={RoutePath.privacy}>Privacy Policy</Link> explains how we handle your personal data.
				If you do not agree, please do not use the service.
			</div>
		),
	},
	{
		heading: "Who can play",
		body: (
			<div className={styles.paragraph}>
				Math Crawler is meant for players aged 13 and older. If you are under 16, ask a parent or guardian for permission
				before you create an account.
			</div>
		),
	},
	{
		heading: "The service",
		body: (
			<div className={styles.paragraph}>
				Math Crawler is a free browser dungeon crawler where you fight by solving math. You can play single-player, local co-op
				or online multiplayer, and use friends and chat. It is a student project (ft_transcendence) at Codam. It is
				provided "as is": features may change, break or be removed, and the service may go offline or shut down at any time without notice.
			</div>
		),
	},
	{
		heading: "Your account",
		body: (
			<ul>
				<li>You can play single-player without an account. Multiplayer, friends and chat require one.</li>
				<li>Use your own email address and keep your password and recovery codes private. Use one account per person.</li>
				<li>You are responsible for everything done with your account. Tell us if you think someone else has accessed it.</li>
				<li>Usernames and display names must not impersonate others or break the rules below.</li>
			</ul>
		),
	},
	{
		heading: "Acceptable use",
		body: (
			<>
				<div className={styles.paragraph}>When using Math Crawler, you must not:</div>
				<ul>
					<li>Harass, threaten or insult other players, or post hate speech, sexual, violent or illegal content in chat, names or avatars.</li>
					<li>Spam other players with messages, friend requests or lobby invitations.</li>
					<li>Cheat, exploit bugs, or use bots, scripts or modified clients to gain an advantage.</li>
					<li>Try to access other people's accounts or data, or attack, overload or reverse-engineer the service's servers, or upload malicious files.</li>
					<li>Share other people's personal information without their permission.</li>
				</ul>
				<div className={styles.paragraph}>If you find a bug or security problem, please report it to us instead of exploiting it.</div>
			</>
		),
	},
	{
		heading: "Our content",
		body: (
			<div className={styles.paragraph}>
				The game itself, including its code, artwork, music, texts and the name Math Crawler, belongs to the Math Crawler team
				and its licensors. Do not copy or reuse it outside the game without our permission. If you send us ideas or
				suggestions, we may use them freely and without payment.
			</div>
		),
	},
	{
		heading: "Your content",
		body: (
			<div className={styles.paragraph}>
				You keep ownership of what you post, such as messages, names and avatars. By posting it, you allow us to store it and
				show it to other players, as far as needed to run the game. Only upload avatars that you have the right to use.
			</div>
		),
	},
	{
		heading: "Moderation",
		body: (
			<div className={styles.paragraph}>
				We may remove content, limit features, or deactivate accounts that break these terms, with or without warning.
			</div>
		),
	},
	{
		heading: "Ending your account",
		body: (
			<div className={styles.paragraph}>
				You can stop using Math Crawler at any time and delete your account on your profile page. The <Link className={styles.link} to={RoutePath.privacy}>Privacy Policy</Link> explains
				what deletion currently removes and what it keeps.
			</div>
		),
	},
	{
		heading: "Liability",
		body: (
			<div className={styles.paragraph}>
				Math Crawler is provided without any guarantees. As far as the law allows, we are not liable for any loss or damage from
				using the service, including lost data, lost progress, or downtime.
			</div>
		),
	},
	{
		heading: "Governing law",
		body: (
			<div className={styles.paragraph}>
				These terms are governed by Dutch law. If you live in the European Union, you keep the protection of the mandatory
				consumer laws of your country. If any part of these terms turns out to be invalid, the rest still applies.
			</div>
		),
	},
	{
		heading: "Changes and contact",
		body: (
			<div className={styles.paragraph}>
				We may update these terms. If we do, the date at the top changes, and continuing to use the service means you
				accept the new terms. Questions? Open an issue in our <a className={styles.link} href={CONTACT_URL} target="_blank" rel="noreferrer">GitHub repository</a>.
			</div>
		),
	},
];

function Intro()
{
  return (
    <div className={styles.paragraph}>
      These terms are the rules for using Math Crawler. Please read them before you play online.
    </div>
  );
}

export default function TermsOfService()
{
	return (
		<LegalPage
			title="TERMS OF SERVICE"
			lastUpdated={LAST_UPDATED}
			intro={<Intro />}
			sections={sections}
		/>
	);
}
