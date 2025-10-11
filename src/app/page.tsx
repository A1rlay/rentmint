import Link from "next/link";
import { db } from "~/server/db"

export default async function HomePage() {

	const posts = await db.query.posts.findMany()
	return (
		<main className="">
			<div className="">
				{posts.map(post => (
					<div key={post.id}>{post.name}</div>
				))}
				<h1>Hello (rentmind in progress)</h1>
			</div>
		</main >
	);
}
