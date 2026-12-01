import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';

type LegalDoc = 'terms' | 'privacy';

/** Terms of Service and Privacy Policy, chosen by the route's `doc` data. */
@Component({
  selector: 'app-legal-page',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="legal">
      <p class="updated">Last updated {{ updated }}</p>
      @if (doc() === 'terms') {
        <h1>Terms of Service</h1>
        <p class="lead">
          These terms cover your use of Travner, a community for planning and sharing trips around Bangladesh. By
          creating an account you agree to them.
        </p>

        <h2>Your account</h2>
        <ul>
          <li>
            Give accurate details and keep your password to yourself. You are responsible for what happens under your
            account.
          </li>
          <li>You must be at least 13 years old to use Travner.</li>
          <li>We may suspend or remove accounts that break these terms.</li>
        </ul>

        <h2>What you post</h2>
        <ul>
          <li>
            You keep ownership of your stories, photos, itineraries and messages. You let Travner store and show them so
            the service works, for example showing your public posts to other travellers.
          </li>
          <li>Only post things you have the right to share, and nothing illegal, hateful, harassing or misleading.</li>
          <li>Don't post other people's personal details without their permission.</li>
          <li>We may remove content that breaks these rules or that people report.</li>
        </ul>

        <h2>Travel buddies, local guides and meeting people</h2>
        <p>
          Travner helps travellers find each other, but we don't check who people are. Arrange meetings and trips with
          care, meet in public places first and use your own judgement. Travner is not part of any agreement you make
          with another traveller or guide.
        </p>

        <h2>Marketplace</h2>
        <ul>
          <li>Sellers are responsible for what they list, its description and delivery.</li>
          <li>
            Payment is cash on delivery or a manual mobile-wallet transfer (bKash, Rocket or Nagad). An order is
            confirmed once its payment has been checked. Settle problems with the seller first, then contact us.
          </li>
        </ul>

        <h2>Travel information and the AI assistant</h2>
        <p>
          Prices, schedules and advice on Travner come from other travellers and from an AI assistant. They can be out
          of date or wrong. Check important details, such as transport times, permits and safety advice, before you rely
          on them.
        </p>

        <h2>Availability</h2>
        <p>
          Travner runs on free hosting and may be slow to start, change or be unavailable at times. We provide it as it
          is, without guarantees, and as far as the law allows we are not liable for losses from using it.
        </p>

        <h2>Changes</h2>
        <p>
          We may update these terms. If the change is significant we will tell you on the site or by email; continuing
          to use Travner means you accept the new version.
        </p>

        <h2>Law</h2>
        <p>These terms are governed by the laws of Bangladesh.</p>

        <p class="see-also">See also the <a routerLink="/privacy">Privacy Policy</a>.</p>
      } @else {
        <h1>Privacy Policy</h1>
        <p class="lead">This explains what Travner collects, why, and who else handles it.</p>

        <h2>What we collect</h2>
        <ul>
          <li><strong>Account details:</strong> username, name, email address and a securely hashed password.</li>
          <li><strong>Profile:</strong> anything you add, such as a bio, location and profile photo.</li>
          <li>
            <strong>What you create:</strong> posts, comments, votes, itineraries, travel buddy and guide listings,
            orders, and chat messages and files.
          </li>
          <li>
            <strong>Technical data:</strong> the server keeps basic request logs (such as IP address and time) to keep
            the service secure and fix problems.
          </li>
        </ul>

        <h2>How we use it</h2>
        <ul>
          <li>To run your account and show your content to the people it is meant for.</li>
          <li>
            To send account emails: verifying your address and resetting your password. We don't send marketing email.
          </li>
          <li>To keep Travner safe, for example limiting repeated sign-in attempts and handling reports.</li>
        </ul>

        <h2>What others can see</h2>
        <p>
          Your public profile, posts, comments, itineraries you make public, and your listings are visible to other
          visitors. Chat messages and files are visible only to the people in that conversation.
        </p>

        <h2>Cookies</h2>
        <p>
          Travner sets one cookie to keep you signed in, valid for up to 7 days. There are no advertising or analytics
          cookies.
        </p>

        <h2>Services that handle your data</h2>
        <ul>
          <li><strong>Vercel</strong> hosts the website.</li>
          <li><strong>Render</strong> runs the server, in Singapore.</li>
          <li><strong>MongoDB</strong> hosting stores the database.</li>
          <li><strong>Cloudinary</strong> stores uploaded photos and chat files. Chat files are kept private.</li>
          <li><strong>An email provider</strong> delivers verification and password emails.</li>
          <li><strong>OpenRouter</strong> processes the questions you ask the AI assistant.</li>
        </ul>
        <p>We don't sell your data.</p>

        <h2>Your choices</h2>
        <ul>
          <li>You can edit your profile and delete your posts at any time.</li>
          <li>To delete your account or get a copy of your data, reply to any email Travner has sent you.</li>
        </ul>

        <h2>Changes</h2>
        <p>If we change this policy in a significant way, we will tell you on the site or by email.</p>

        <p class="see-also">See also the <a routerLink="/terms">Terms of Service</a>.</p>
      }
    </article>
  `,
  styles: `
    .legal {
      max-width: 68ch;
      margin: 0 auto;
      padding: var(--sp-8) var(--sp-5) var(--sp-10, 64px);
      color: var(--text);
      line-height: 1.65;
    }
    h1 {
      margin: 0 0 var(--sp-3);
      font-family: var(--font-display);
      font-size: clamp(2rem, 4vw, 2.5rem);
      font-weight: 500;
      letter-spacing: -0.01em;
    }
    h2 {
      margin: var(--sp-6) 0 var(--sp-2);
      font-size: 1.125rem;
      font-weight: 600;
    }
    p,
    ul {
      margin: 0 0 var(--sp-3);
      color: var(--text-2);
    }
    ul {
      padding-left: 1.25rem;
    }
    li + li {
      margin-top: 6px;
    }
    strong {
      color: var(--text);
      font-weight: 600;
    }
    .updated {
      margin-bottom: var(--sp-2);
      color: var(--text-3);
      font-size: 0.875rem;
    }
    .lead {
      font-size: 1.0625rem;
    }
    .see-also {
      margin-top: var(--sp-8);
      padding-top: var(--sp-4);
      border-top: 1px solid var(--line);
    }
    a {
      color: var(--accent-ink, var(--accent));
    }
  `,
})
export class LegalPageComponent {
  private readonly route = inject(ActivatedRoute);
  protected readonly doc = toSignal(this.route.data.pipe(map((data) => (data['doc'] as LegalDoc) ?? 'terms')), {
    initialValue: 'terms' as LegalDoc,
  });
  protected readonly updated = '2 December 2026';
}
