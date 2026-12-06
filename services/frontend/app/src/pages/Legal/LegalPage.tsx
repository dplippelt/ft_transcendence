import type React from "react";
import styles from "./Legal.module.scss";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuTitle } from "../../components/PageTitle";
import { BottomButtons } from "../../components/ButtonContainers";
import { BackButton } from "../../components/Buttons";
import { RoutePath } from "../../utils/utils";

export interface ILegalSection
{
	heading: string;
	body: React.ReactNode;
}

interface ILegalPage
{
	title: string;
	lastUpdated: string;
	intro: React.ReactNode;
	sections: ILegalSection[];
}

interface ILegalWindow
{
	lastUpdated: string;
	intro: React.ReactNode;
	sections: ILegalSection[];
}

interface ISections
{
	sections: ILegalSection[];
}

export const CONTACT_URL = "https://github.com/dplippelt/ft_transcendence/issues";

function Sections( { sections } : ISections )
{
	return (
		<>
			{sections.map((section, idx) => (
				<div key={section.heading} className={styles.section}>
					<div className={styles.sectionTitle}>{idx + 1}. {section.heading}</div>
					{section.body}
				</div>
			))}
		</>
	);
}

function LegalWindow( { lastUpdated, intro, sections } : ILegalWindow )
{
	return (
		<div className={styles.legalWindow}>
			<div className={styles.content}>
				<div className={styles.updated}>Last updated: {lastUpdated}</div>
				<div className={styles.intro}>{intro}</div>
				<Sections sections={sections} />
			</div>
		</div>
	);
}

export default function LegalPage( { title, lastUpdated, intro, sections } : ILegalPage )
{
	return (
		<>
			<Background />
			<Page>
				<MenuTitle title={title} />
				<LegalWindow lastUpdated={lastUpdated} intro={intro} sections={sections} />
				<BottomButtons>
					<BackButton fallback={RoutePath.landingPage} />
				</BottomButtons>
			</Page>
		</>
	);
}
