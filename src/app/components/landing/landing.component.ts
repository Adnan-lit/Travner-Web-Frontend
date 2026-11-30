import { Component, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../services/auth.service';
import { RevealDirective } from '../../shared/reveal.directive';
import { MAP_OUTLINE, MAP_ROUTE, MAP_STOPS, MAP_VIEWBOX, MapStop } from './landing-map';

interface Feature {
  icon: string;
  title: string;
  text: string;
  link: string;
}

interface Place {
  slug: string;
  name: string;
  region: string;
  text: string;
  alt: string;
  /** Spans two columns; three wide cards give a zig-zag of full rows. */
  wide?: boolean;
}

/** Stops that get a photo callout on the hero map, and which side the card sits. */
const CALLOUTS: Record<string, 'left' | 'above'> = {
  sylhet: 'above',
  'coxs-bazar': 'left',
  sundarbans: 'above',
};

@Component({
  selector: 'app-landing',
  imports: [RouterModule, RevealDirective],
  templateUrl: './landing.component.html',
  styleUrls: ['./landing.component.css'],
})
export class LandingComponent {
  private readonly authService = inject(AuthService);

  readonly currentUser = toSignal(this.authService.currentUser$, { initialValue: null });

  readonly viewBox = MAP_VIEWBOX;
  readonly outline = MAP_OUTLINE;
  readonly route = MAP_ROUTE;
  readonly stops = MAP_STOPS;
  readonly mapWidth = Number(MAP_VIEWBOX.split(' ')[2]);
  readonly mapHeight = Number(MAP_VIEWBOX.split(' ')[3]);

  readonly features: Feature[] = [
    {
      icon: 'fa-book-open',
      title: 'Trip stories',
      text: 'Read and post trip reports with photos, costs and what to skip',
      link: '/community',
    },
    {
      icon: 'fa-user-group',
      title: 'Travel buddies',
      text: 'Find people heading to the same place on the same dates',
      link: '/travel-buddies',
    },
    {
      icon: 'fa-route',
      title: 'Itineraries',
      text: 'Plan a trip day by day and share the plan with your group',
      link: '/itineraries',
    },
    {
      icon: 'fa-compass',
      title: 'Local guides',
      text: 'Book guides who know the area and speak your language',
      link: '/local-guides',
    },
    {
      icon: 'fa-bag-shopping',
      title: 'Marketplace',
      text: 'Buy and sell travel gear with other travelers',
      link: '/marketplace',
    },
    {
      icon: 'fa-comments',
      title: 'Chat',
      text: 'Message travelers and trip groups in real time',
      link: '/chat',
    },
  ];

  readonly places: Place[] = [
    {
      slug: 'coxs-bazar',
      wide: true,
      name: "Cox's Bazar",
      region: 'Chattogram',
      text: 'About 120 km of unbroken sea beach, the longest natural one anywhere',
      alt: "Painted fishing boats on the sand at Cox's Bazar",
    },
    {
      slug: 'sylhet',
      name: 'Sreemangal',
      region: 'Sylhet',
      text: 'Tea estates, Lawachara rainforest and seven-layer tea',
      alt: 'Rows of tea bushes under shade trees in Sylhet',
    },
    {
      slug: 'sundarbans',
      name: 'Sundarbans',
      region: 'Khulna',
      text: 'The largest mangrove forest, reached by launch from Khulna',
      alt: 'Still water under mangrove trees in the Sundarbans',
    },
    {
      slug: 'bandarban',
      wide: true,
      name: 'Bandarban',
      region: 'Chattogram',
      text: 'Hill roads to Nilgiri and Nafakhum, best in the dry season',
      alt: 'Fog over green hills in Bandarban',
    },
    {
      slug: 'st-martins',
      name: "St. Martin's",
      region: "Cox's Bazar",
      text: 'The only coral island in Bangladesh, reached by boat from Teknaf',
      alt: "A wooden boat on blue water near St. Martin's Island",
    },
    {
      slug: 'dhaka',
      wide: true,
      name: 'Dhaka',
      region: 'Dhaka',
      text: 'Old Dhaka food streets, Ahsan Manzil and boats on the Buriganga',
      alt: 'Aerial view of Dhaka with a river through the city',
    },
  ];

  readonly photoCredits = 'Shakib Uzzaman, Mosharraf Hossain, Mamun Srizon, Shahriar Rahman, mrf fardus and MSI Sakib';

  /** Position of a stop as a percentage of the map box, for HTML callouts over the SVG. */
  pos(stop: MapStop): { left: string; top: string } {
    return { left: `${(stop.x / this.mapWidth) * 100}%`, top: `${(stop.y / this.mapHeight) * 100}%` };
  }

  callout(stop: MapStop): 'left' | 'above' | null {
    return CALLOUTS[stop.slug] ?? null;
  }
}
